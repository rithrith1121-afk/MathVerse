import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Sparkles, ArrowLeft, Loader2, PlaySquare, AlertCircle,
  Copy, Check, CheckCircle2, ImagePlus, Camera, X, Zap,
  Download, Crop, RotateCcw, FileText, Trash2, Edit3
} from "lucide-react";
import { MathLevel, UserState } from "../types";
import { solveMathStreaming, solveImage } from "../services/ai/AIManager";
import { formatResponse, stripHtml } from "../services/ai/ResponseFormatter";
import { formatUserError } from "../services/ai/ErrorHandler";
import type { MathVerseError } from "../services/ai/ErrorHandler";
import { MathRenderer } from "./MathRenderer";
import { supabase } from "../lib/supabase";
import CameraCapture from "./CameraCapture";
import ImageCropper from "./ImageCropper";
import { downloadAnswerKeyPdf } from "../services/pdfService";
import { processDocumentFile, ProcessedDocument } from "../services/document/documentService";
import type { ExtractedQuestion } from "../services/document/questionExtractor";

interface AISolverScreenProps {
  userState: UserState;
  onBack: () => void;
  onIncrementSolved: () => void;
}

export default function AISolverScreen({ userState, onBack, onIncrementSolved }: AISolverScreenProps) {
  const currentLevel: MathLevel = userState.currentLevel!;
  const [problemText, setProblemText] = useState("");
  const [solving, setSolving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [solutionHTML, setSolutionHTML] = useState<string | null>(null);
  const [solutionRaw, setSolutionRaw] = useState<string | null>(null);
  const [streamingRaw, setStreamingRaw] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [solveStage, setSolveStage] = useState<string>("");
  const abortRef = useRef<AbortController | null>(null);

  // Image state (upload or camera)
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageSource, setImageSource] = useState<"upload" | "camera" | null>(null);
  const [isCropped, setIsCropped] = useState(false);
  const [showCropper, setShowCropper] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Multi-file document state (PDF, DOCX, multi-image)
  const [documents, setDocuments] = useState<ProcessedDocument[]>([]);
  const [docProcessing, setDocProcessing] = useState(false);
  const [docStatus, setDocStatus] = useState("");
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  // PDF download state
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [pdfDownloaded, setPdfDownloaded] = useState(false);

  // Quick pre-set complex problems
  const presets = [
    {
      title: "Evaluate Integral of Sin(x) Cos(x) dx",
      text: "Evaluate the indefinite integral: ∫ sin(x) * cos(x) dx",
    },
    {
      title: "Solve Quadratic 3x² - 5x + 2 = 0",
      text: "Solve for x: 3x² - 5x + 2 = 0 with full derivation steps.",
    },
    {
      title: "Laplace Transform of e^{-2t} sin(4t)",
      text: "Find the Laplace Transform of f(t) = e^{-2t} * sin(4t).",
    }
  ];

  // ── Image Helpers ────────────────────────────────────────────────────────────

  const clearImage = useCallback(() => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setOriginalFile(null);
    setImageFile(null);
    setImagePreviewUrl(null);
    setImageSource(null);
    setIsCropped(false);
    setShowCropper(false);
    // reset file input so the same file can be re-selected
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [imagePreviewUrl]);

  const applyImageFile = (file: File) => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setOriginalFile(file);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    setIsCropped(false);
    setShowCropper(false);
  };

  const handleCropConfirmed = (croppedFile: File) => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(croppedFile);
    setImagePreviewUrl(URL.createObjectURL(croppedFile));
    setIsCropped(true);
    setShowCropper(false);
  };

  const handleResetToOriginal = () => {
    if (!originalFile) return;
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(originalFile);
    setImagePreviewUrl(URL.createObjectURL(originalFile));
    setIsCropped(false);
  };

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Upload Image ─────────────────────────────────────────────────────────────

  const handleUploadClick = () => fileInputRef.current?.click();

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    // Single image upload: preserve exact existing image + cropper flow
    if (files.length === 1 && files[0].type.startsWith("image/")) {
      setError("");
      setDocuments([]);
      applyImageFile(files[0]);
      setImageSource("upload");
      return;
    }

    // Multi-file / PDF / DOCX flow
    clearImage();
    setError("");
    setDocProcessing(true);
    setDocStatus("Validating files...");

    const processed: ProcessedDocument[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        const doc = await processDocumentFile(file, (status) => setDocStatus(status));
        processed.push(doc);
      } catch (err: unknown) {
        errors.push(err instanceof Error ? err.message : `Failed to process ${file.name}`);
      }
    }

    setDocProcessing(false);
    setDocStatus("");
    if (fileInputRef.current) fileInputRef.current.value = "";

    if (errors.length > 0) {
      setError(errors.join(" "));
    }
    if (processed.length > 0) {
      setDocuments((prev) => [...prev, ...processed]);
    }
  };

  const removeDocument = (docId: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
  };

  const toggleQuestionSelect = (docId: string, qId: string) => {
    setDocuments((prev) =>
      prev.map((d) =>
        d.id !== docId
          ? d
          : {
              ...d,
              questions: d.questions.map((q) =>
                q.id === qId ? { ...q, selected: !q.selected } : q
              ),
            }
      )
    );
  };

  const selectAllQuestions = (docId: string, selected: boolean) => {
    setDocuments((prev) =>
      prev.map((d) =>
        d.id !== docId
          ? d
          : {
              ...d,
              questions: d.questions.map((q) => ({ ...q, selected })),
            }
      )
    );
  };

  const updateQuestionText = (docId: string, qId: string, newText: string) => {
    setDocuments((prev) =>
      prev.map((d) =>
        d.id !== docId
          ? d
          : {
              ...d,
              questions: d.questions.map((q) =>
                q.id === qId ? { ...q, text: newText } : q
              ),
            }
      )
    );
  };

  // ── Camera Capture ───────────────────────────────────────────────────────────

  const handleCameraCapture = (file: File) => {
    applyImageFile(file);
    setImageSource("camera");
    setShowCamera(false);
  };

  // ── Solve ────────────────────────────────────────────────────────────────────

  const handleSolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!problemText.trim() && !imageFile && !hasSelectedDocContent) return;

    // Cancel any previous request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSolving(true);
    setError("");
    setSolutionHTML(null);
    setSolutionRaw(null);
    setStreamingRaw("");
    setIsStreaming(false);

    try {
      if (imageFile) {
        // ── Image path: OCR + vision model chain ─────────────────────────
        setSolveStage("Preprocessing image…");
        const result = await solveImage({
          file: imageFile,
          level: currentLevel.name,
          learningMode: userState.learningMode,
          additionalText: problemText.trim() || undefined,
          onProgress: (stage) => {
            const labels = {
              validating: "Validating image…",
              preprocessing: "Enhancing image for OCR…",
              sending: "Sending to vision AI…",
              formatting: "Formatting solution…",
            };
            setSolveStage(labels[stage]);
          },
        });
        setSolutionHTML(result.html);
        setSolutionRaw(result.raw);
        setSolveStage("");
        onIncrementSolved();
        if (userState.email) {
          await supabase.from("ai_history").insert({
            user_email: userState.email,
            question: `[image${problemText.trim() ? ` + "${problemText.trim()}"` : ""}]`,
            answer: stripHtml(result.html),
            input_type: imageSource ?? "upload",
          });
        }
      } else if (documents.length > 0) {
        // ── Document path: selected extracted questions or scanned pages ──
        const selectedQuestions = documents.flatMap((d) =>
          d.questions.filter((q) => q.selected && q.text.trim())
        );
        const firstAttachedImage = documents.flatMap((d) => d.attachedImages)[0];

        if (selectedQuestions.length === 0 && firstAttachedImage) {
          setSolveStage("Sending scanned document page to vision AI…");
          const result = await solveImage({
            file: firstAttachedImage,
            level: currentLevel.name,
            learningMode: userState.learningMode,
            additionalText: problemText.trim() || undefined,
          });
          setSolutionHTML(result.html);
          setSolutionRaw(result.raw);
          setSolveStage("");
          onIncrementSolved();
        } else {
          // Batch selected questions into safe chunks (< 8,000 chars) to avoid HTTP 413 Payload Too Large
          const MAX_CHUNK_CHARS = 8000;
          const chunks: string[] = [];
          let currentChunk = problemText.trim() ? `${problemText.trim()}\n\n` : "";

          for (const q of selectedQuestions) {
            const entry = `${q.numberLabel}: ${q.text}`.slice(0, MAX_CHUNK_CHARS);
            if (currentChunk.length + entry.length + 2 > MAX_CHUNK_CHARS && currentChunk.trim()) {
              chunks.push(currentChunk.trim());
              currentChunk = entry;
            } else {
              currentChunk += (currentChunk ? "\n\n" : "") + entry;
            }
          }
          if (currentChunk.trim()) chunks.push(currentChunk.trim());

          setIsStreaming(true);
          let combinedHtml = "";
          let combinedRaw = "";

          for (let i = 0; i < chunks.length; i++) {
            setSolveStage(
              chunks.length > 1
                ? `Solving batch ${i + 1} of ${chunks.length}…`
                : "Solving extracted document questions…"
            );

            const batchResult = await new Promise<{ html: string; raw: string }>((resolve, reject) => {
              solveMathStreaming(
                chunks[i],
                currentLevel.name,
                {
                  onChunk: (accumulated) => {
                    setStreamingRaw(combinedRaw ? `${combinedRaw}\n\n---\n\n${accumulated}` : accumulated);
                    setSolveStage("");
                  },
                  onComplete: (result) => resolve(result),
                  onError: (err) => reject(err),
                },
                userState.learningMode
              );
            });

            combinedHtml += (combinedHtml ? "<hr class='my-6 border-slate-800' />" : "") + batchResult.html;
            combinedRaw += (combinedRaw ? "\n\n---\n\n" : "") + batchResult.raw;
          }

          setSolutionHTML(combinedHtml);
          setSolutionRaw(combinedRaw);
          setIsStreaming(false);
          setSolveStage("");
          onIncrementSolved();
        }
      } else {
        // ── Text path: streaming ─────────────────────────────────────────
        setIsStreaming(true);
        setSolveStage("Connecting to AI…");

        await new Promise<void>((resolve) => {
          solveMathStreaming(
            problemText,
            currentLevel.name,
            {
              onChunk: (accumulated) => {
                setStreamingRaw(accumulated);
                setSolveStage("");
              },
              onComplete: (result) => {
                setIsStreaming(false);
                setSolutionHTML(result.html);
                setSolutionRaw(result.raw);
                setStreamingRaw("");
                onIncrementSolved();
                if (userState.email) {
                  supabase.from("ai_history").insert({
                    user_email: userState.email,
                    question: problemText,
                    answer: result.raw,
                    input_type: "text",
                  });
                }
                resolve();
              },
              onError: (err: MathVerseError) => {
                setIsStreaming(false);
                setError(formatUserError(err));
                resolve();
              },
              signal: controller.signal,
            },
            userState.learningMode
          );
        });
      }
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'userMessage' in err
          ? formatUserError(err as MathVerseError)
          : 'MathVerse AI is temporarily unavailable.';
      setError(msg);
      setIsStreaming(false);
    } finally {
      setSolving(false);
      setSolveStage("");
    }
  };

  const handleCopySolution = () => {
    if (!solutionRaw) return;
    navigator.clipboard.writeText(solutionRaw);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPdf = async () => {
    if (!solutionRaw || pdfGenerating) return;
    setPdfGenerating(true);
    try {
      await downloadAnswerKeyPdf({
        problemText: problemText.trim() || (imageFile ? `Image Problem (${imageFile.name})` : "Engineering Mathematics Problem"),
        solutionRaw,
        levelName: currentLevel.name,
      });
      setPdfDownloaded(true);
      setTimeout(() => setPdfDownloaded(false), 2500);
    } catch (err) {
      console.error("PDF generation failed:", err);
      setError("Unable to generate the PDF. Please try again.");
    } finally {
      setPdfGenerating(false);
    }
  };

  // Cancel in-flight request on unmount
  useEffect(() => {
    return () => { abortRef.current?.abort(); };
  }, []);

  const hasSelectedDocContent = documents.some(
    (d) => d.questions.some((q) => q.selected && q.text.trim()) || d.attachedImages.length > 0
  );
  const canSubmit = !solving && !isStreaming && !docProcessing && (!!problemText.trim() || !!imageFile || hasSelectedDocContent);

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="relative min-h-screen">
      {/* Background Particles */}
      <div className="particles-layer"></div>

      {/* Camera Modal */}
      {showCamera && (
        <CameraCapture
          onCapture={handleCameraCapture}
          onClose={() => setShowCamera(false)}
        />
      )}

      {/* Image Cropper Modal */}
      {showCropper && (originalFile || imageFile) && (
        <ImageCropper
          imageFile={originalFile || imageFile!}
          onConfirmCrop={handleCropConfirmed}
          onCancel={() => setShowCropper(false)}
        />
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".png,.jpg,.jpeg,.webp,.pdf,.docx,.doc,image/png,image/jpeg,image/webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Top Header */}
      <header className="fixed top-0 w-full z-50 flex items-center justify-between px-6 md:px-16 h-16 bg-[#0f131f]/60 backdrop-blur-xl border-b border-white/10 shadow-[0_0_20px_rgba(0,210,255,0.05)]">
        <button
          onClick={onBack}
          className="text-cyan-400 hover:scale-95 transition-transform p-2 rounded-full hover:bg-white/5 cursor-pointer flex items-center gap-1 text-sm uppercase tracking-wider font-mono focus:outline-none"
        >
          <ArrowLeft className="w-4 h-4" /> Exit Solver
        </button>
        <div className="font-sans font-bold text-sm tracking-tight text-slate-400 flex items-center gap-1.5">
          <span className="hidden md:inline">Target Calibration:</span>
          <span className="hidden sm:inline md:hidden">Target:</span>
          <span className="text-cyan-400 font-mono px-2 py-0.5 border border-cyan-500/20 bg-cyan-950/20 rounded-full text-xs max-w-[120px] sm:max-w-none truncate">
            {currentLevel.name}
          </span>
        </div>
      </header>

      {/* Main Grid */}
      <main className="container mx-auto px-6 md:px-16 pt-24 pb-16 max-w-7xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* ── Left Column: Input ────────────────────────────────────── */}
          <div className="lg:col-span-5 flex flex-col gap-6">

            {/* Context / Presets card */}
            <div className="glass-card rounded-2xl p-6 border border-slate-800">
              <h3 className="text-sm font-mono uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#00FBFF]" /> Math Solver Synthesizer
              </h3>
              <p className="text-xs text-slate-400 font-sans leading-relaxed">
                Type a problem, upload an image, or capture from your camera. MathVerse AI will read and solve it step by step.
              </p>

              {/* Presets */}
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-2">
                <div className="text-[10px] font-mono uppercase text-slate-500 tracking-wider">Try predefined triggers</div>
                {presets.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => { setProblemText(p.text); clearImage(); }}
                    className="w-full text-left p-2.5 rounded-lg bg-slate-950 border border-slate-900 hover:border-cyan-500/40 text-xs text-slate-400 hover:text-[#00FBFF] transition-all cursor-pointer font-sans truncate block"
                  >
                    {p.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Input Form */}
            <form onSubmit={handleSolve} className="flex flex-col gap-4">

              {/* Textarea wrapper with action buttons inside */}
              <div className="relative w-full rounded-xl bg-slate-950 border border-slate-800 focus-within:border-cyan-500 transition-all overflow-hidden">
                <textarea
                  placeholder="e.g. Find the roots of f(x) = x³ - 3x² + x - 3 or type any math problem here..."
                  value={problemText}
                  onChange={(e) => setProblemText(e.target.value)}
                  className="w-full p-4 pb-14 bg-transparent text-sm font-sans focus:ring-0 text-[#dfe2f3] placeholder-slate-600 outline-none resize-none"
                  rows={6}
                />

                {/* Action buttons — bottom-right inside textarea */}
                <div className="absolute bottom-3 right-3 flex items-center gap-2">
                  {/* Upload Image */}
                  <button
                    type="button"
                    onClick={handleUploadClick}
                    title="Upload Image"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-cyan-500/50 text-slate-300 hover:text-cyan-300 text-xs font-mono transition-all cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Upload</span>
                  </button>

                  {/* Open Camera */}
                  <button
                    type="button"
                    onClick={() => setShowCamera(true)}
                    title="Open Camera"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-cyan-500/50 text-slate-300 hover:text-cyan-300 text-xs font-mono transition-all cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Camera</span>
                  </button>
                </div>
              </div>

              {/* Image Preview (below input box) */}
              {imageFile && imagePreviewUrl && (
                <div className="relative rounded-xl overflow-hidden border border-cyan-500/20 bg-slate-950 shadow-[0_0_20px_rgba(0,210,255,0.07)]">
                  {/* Badge */}
                  <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-900/80 backdrop-blur-sm text-[10px] font-mono text-cyan-400 border border-cyan-500/20">
                    {imageSource === "camera" ? <Camera className="w-3 h-3" /> : <ImagePlus className="w-3 h-3" />}
                    <span>{imageSource === "camera" ? "Camera Capture" : "Uploaded Image"}</span>
                    {isCropped && (
                      <span className="ml-1 px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-[9px] font-bold">
                        Cropped
                      </span>
                    )}
                  </div>

                  {/* Remove button */}
                  <button
                    type="button"
                    onClick={clearImage}
                    title="Remove image"
                    className="absolute top-2 right-2 z-10 p-1.5 rounded-lg bg-slate-900/80 backdrop-blur-sm text-slate-400 hover:text-red-400 border border-slate-700 hover:border-red-500/50 transition-all cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>

                  <img
                    src={imagePreviewUrl}
                    alt="Math problem image"
                    className="w-full max-h-56 object-contain p-2"
                  />

                  {/* Action buttons bar */}
                  <div className="border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-900/60">
                    <span className="text-[10px] text-slate-500 font-mono truncate max-w-[130px] sm:max-w-[180px]">
                      {imageFile.name}
                    </span>

                    <div className="flex items-center gap-2">
                      {/* Crop Button */}
                      <button
                        type="button"
                        onClick={() => setShowCropper(true)}
                        title="Crop mathematical problem area"
                        className="text-[11px] font-mono font-medium text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer flex items-center gap-1 px-2.5 py-1 rounded bg-cyan-950/50 border border-cyan-500/30 hover:border-cyan-400/60 shadow-[0_0_8px_rgba(0,210,255,0.1)]"
                      >
                        <Crop className="w-3 h-3" /> {isCropped ? "Adjust Crop" : "Crop Image"}
                      </button>

                      {/* Reset to Original if cropped */}
                      {isCropped && originalFile && (
                        <button
                          type="button"
                          onClick={handleResetToOriginal}
                          title="Restore original uncropped image"
                          className="text-[11px] font-mono text-slate-400 hover:text-slate-200 transition-colors cursor-pointer flex items-center gap-1 px-2 py-1 rounded border border-slate-800 hover:border-slate-700"
                        >
                          <RotateCcw className="w-3 h-3" /> Original
                        </button>
                      )}

                      {/* Replace */}
                      <button
                        type="button"
                        onClick={handleUploadClick}
                        className="text-[11px] font-mono text-slate-400 hover:text-slate-300 transition-colors cursor-pointer flex items-center gap-1 px-2 py-1"
                      >
                        <ImagePlus className="w-3 h-3" /> Replace
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Document Processing Indicator */}
              {docProcessing && (
                <div className="rounded-xl bg-slate-950 border border-cyan-500/30 p-3 flex items-center gap-2.5 text-xs font-mono text-cyan-300">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span className="truncate">{docStatus || "Processing document..."}</span>
                </div>
              )}

              {/* Document Preview & Question Verification */}
              {documents.length > 0 && (
                <div className="space-y-3">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden"
                    >
                      <div className="flex items-center justify-between px-3 py-2 bg-slate-900/80 border-b border-slate-800 gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                          <span className="text-xs font-mono text-slate-200 truncate">
                            {doc.fileName}
                          </span>
                          <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 shrink-0">
                            {doc.category} · {doc.pageCount}p · {(doc.fileSizeBytes / 1024).toFixed(0)}KB
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeDocument(doc.id)}
                          title="Remove file"
                          className="text-slate-400 hover:text-red-400 p-1 rounded transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {doc.warnings.length > 0 && (
                        <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-[11px] text-amber-300">
                          {doc.warnings.join(" ")}
                        </div>
                      )}

                      {doc.questions.length > 0 && (
                        <div className="p-3 space-y-2 max-h-64 overflow-y-auto">
                          <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
                            <span>Detected Questions ({doc.questions.length})</span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => selectAllQuestions(doc.id, true)}
                                className="text-cyan-400 hover:underline cursor-pointer"
                              >
                                Select All
                              </button>
                              <button
                                type="button"
                                onClick={() => selectAllQuestions(doc.id, false)}
                                className="text-slate-400 hover:underline cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          </div>

                          {doc.questions.map((q) => (
                            <div
                              key={q.id}
                              className={`rounded-lg border p-2 text-xs transition-colors ${
                                q.selected
                                  ? "border-cyan-500/40 bg-cyan-950/15"
                                  : "border-slate-800 bg-slate-900/40"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <label className="flex items-center gap-2 cursor-pointer font-mono text-[11px] text-cyan-300">
                                  <input
                                    type="checkbox"
                                    checked={q.selected}
                                    onChange={() => toggleQuestionSelect(doc.id, q.id)}
                                    className="accent-cyan-400"
                                  />
                                  <span>{q.numberLabel}</span>
                                  {q.sourcePage && (
                                    <span className="text-slate-500">· p.{q.sourcePage}</span>
                                  )}
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingQuestionId(editingQuestionId === q.id ? null : q.id)
                                  }
                                  className="text-[10px] font-mono text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  {editingQuestionId === q.id ? "Done" : "Edit"}
                                </button>
                              </div>
                              {editingQuestionId === q.id ? (
                                <textarea
                                  value={q.text}
                                  onChange={(e) => updateQuestionText(doc.id, q.id, e.target.value)}
                                  rows={3}
                                  className="w-full p-2 rounded bg-slate-950 border border-slate-700 text-xs text-slate-200 font-sans outline-none focus:border-cyan-500"
                                />
                              ) : (
                                <p className="text-slate-300 whitespace-pre-wrap break-words line-clamp-3">
                                  {q.text}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={!canSubmit}
                className={`w-full cursor-pointer bg-gradient-to-r from-cyan-500 to-cyan-300 font-mono text-xs uppercase tracking-wider font-bold py-3 px-4 rounded-lg flex items-center justify-center gap-2 transition-all duration-300 text-slate-950 ${
                  !canSubmit ? "opacity-35 cursor-not-allowed" : "hover:shadow-[0_0_20px_rgba(3,226,255,0.4)]"
                }`}
              >
                {solving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                    <span>Resolving Orbit...</span>
                  </>
                ) : (
                  <>
                    <PlaySquare className="w-4 h-4" />
                    <span>Trigger AI Resolution</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* ── Right Column: Solution Viewer ─────────────────────────── */}
          <div className="lg:col-span-7">

            {/* Loading/Streaming state */}
            {(solving && !isStreaming) && (
              <div className="glass-card rounded-2xl p-8 border border-cyan-500/10 bg-slate-950/20 flex flex-col items-center justify-center min-h-[400px] text-center gap-6">
                <Loader2 className="w-12 h-12 text-cyan-400 animate-spin" />
                <div className="space-y-2">
                  <h4 className="text-[#00FBFF] text-lg font-bold font-sans tracking-tight animate-pulse">
                    {solveStage || "Calibrating Vector Steps"}
                  </h4>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto font-sans">
                    MathVerse is parsing structural logic via Groq generation. Formulating intuitive answers with step-by-step takeaways.
                  </p>
                </div>
                <div className="w-full max-w-md space-y-3 mt-4">
                  <div className="h-4 bg-slate-900 rounded-full animate-pulse w-3/4"></div>
                  <div className="h-3.5 bg-slate-900 rounded-full animate-pulse w-11/12"></div>
                  <div className="h-3.5 bg-slate-900/60 rounded-full animate-pulse w-5/6"></div>
                  <div className="h-4 bg-slate-900/40 rounded-full animate-pulse w-2/3"></div>
                </div>
              </div>
            )}

            {/* Streaming output — live token-by-token display */}
            {isStreaming && streamingRaw && (
              <div className="glass-panel rounded-2xl border border-cyan-500/30 overflow-hidden shadow-2xl relative">
                <div className="bg-slate-950/60 border-b border-slate-900 px-6 py-3 flex items-center gap-2 text-xs font-mono text-cyan-400 uppercase tracking-widest">
                  <Zap className="w-3.5 h-3.5 text-yellow-400 animate-pulse" />
                  Streaming Live Response…
                </div>
                <div className="p-6 md:p-8 max-h-[600px] overflow-y-auto font-sans text-slate-300">
                  <MathRenderer text={streamingRaw} />
                </div>
              </div>
            )}

            {/* Error state */}
            {error && (
              <div className="glass-card rounded-2xl p-6 border border-red-500/30 bg-red-950/10 flex items-start gap-4 min-h-[150px] mb-4">
                <AlertCircle className="text-red-400 w-6 h-6 flex-shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <h4 className="text-red-200 font-bold text-sm">Service Unavailable</h4>
                  <p className="text-xs text-red-300/80 leading-relaxed max-w-md">{error}</p>
                </div>
              </div>
            )}

            {/* Empty state */}
            {!solving && !error && !solutionRaw && (
              <div className="glass-card rounded-2xl p-8 border border-dashed border-slate-800 flex flex-col items-center justify-center min-h-[420px] text-center text-slate-500 gap-4">
                <Sparkles className="w-12 h-12 text-slate-700 animate-pulse" />
                <div>
                  <h4 className="text-white text-md font-bold mb-1 font-sans">AI Solver Console Stationary</h4>
                  <p className="text-xs text-slate-400 max-w-xs mx-auto font-sans leading-relaxed">
                    Type a problem, upload an image, or capture from your camera to activate AI synthesis.
                  </p>
                </div>
              </div>
            )}

            {/* Solution output */}
            {!isStreaming && !error && solutionRaw && (
              <div className="glass-panel rounded-2xl border border-[#00FBFF]/20 overflow-hidden shadow-2xl relative">

                {/* Result header */}
                <div className="bg-slate-950/60 border-b border-slate-900 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#00FBFF] uppercase tracking-widest">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Math Resolution Complete
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleCopySolution}
                      className="flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-cyan-400 py-1.5 px-3 rounded-lg border border-slate-900 hover:border-cyan-500 transition-all cursor-pointer bg-slate-950/20"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Text</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={handleDownloadPdf}
                      disabled={pdfGenerating}
                      title="Download complete answer key as a PDF document"
                      className="flex items-center gap-1.5 text-xs font-mono text-cyan-400 hover:text-cyan-300 py-1.5 px-3 rounded-lg border border-cyan-500/40 hover:border-cyan-400 transition-all cursor-pointer bg-cyan-950/40 hover:bg-cyan-900/40 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_12px_rgba(0,210,255,0.12)]"
                    >
                      {pdfGenerating ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                          <span>Generating PDF…</span>
                        </>
                      ) : pdfDownloaded ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">PDF Downloaded</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Download Answer Key</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Formatted solution body */}
                <div className="p-6 md:p-8 max-h-[600px] overflow-y-auto font-sans text-slate-300">
                  <MathRenderer text={solutionRaw} />
                </div>

                {/* Footer stamp */}
                <div className="bg-slate-950/40 border-t border-slate-900 px-6 py-3 text-[10px] text-slate-500 font-mono flex items-center justify-between">
                  <span>RESOLVED MATRIX VECTOR VERIFIED</span>
                  <span>CALIBRATION SUITABLE</span>
                </div>
              </div>
            )}
          </div>

        </div>
      </main>
    </div>
  );
}
