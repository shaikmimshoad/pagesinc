import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { FileUp } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { UploadHero } from './components/UploadHero';
import { AnalysisProgressView } from './components/AnalysisProgressView';
import { PasswordPrompt } from './components/PasswordModal';
import { ResultsWorkspace } from './components/ResultsWorkspace';
import { analyzePdfDocument, isPasswordError } from './lib/pdfAnalyzer';
import { generateSamplePdf } from './lib/samplePdf';
import { AnalysisProgress, DocumentAnalysis, WorkspaceSection } from './types/pdf';

interface PendingEncryptedFile {
  bytes: Uint8Array;
  fileName: string;
  fileSizeBytes: number;
  incorrect: boolean;
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);

  const [analysis, setAnalysis] = useState<DocumentAnalysis | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [pendingEncrypted, setPendingEncrypted] = useState<PendingEncryptedFile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('overview');
  const [globalDragOver, setGlobalDragOver] = useState(false);

  const destroyCurrentDoc = useCallback(() => {
    if (pdfDocRef.current) {
      pdfDocRef.current.loadingTask.destroy().catch(() => undefined);
      pdfDocRef.current = null;
    }
    setPdfDoc(null);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      destroyCurrentDoc();
    };
  }, [destroyCurrentDoc]);

  const runAnalysis = useCallback(
    async (
      bytes: Uint8Array,
      fileName: string,
      fileSizeBytes: number,
      password?: string
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMessage(null);
      setPendingEncrypted(null);
      setProgress({ phase: 'loading', currentPage: 0, totalPages: 0, fileName });

      try {
        const result = await analyzePdfDocument({
          data: bytes,
          fileName,
          fileSizeBytes,
          password,
          onProgress: (p) => setProgress(p),
          signal: controller.signal,
        });

        destroyCurrentDoc();
        pdfDocRef.current = result.document;
        setPdfDoc(result.document);
        setAnalysis(result.analysis);
        setActiveSection('overview');
        setProgress(null);
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          setProgress(null);
          return;
        }
        const pw = isPasswordError(err);
        if (pw.needed) {
          setProgress(null);
          setPendingEncrypted({
            bytes,
            fileName,
            fileSizeBytes,
            incorrect: pw.incorrect,
          });
          return;
        }
        setProgress(null);
        setErrorMessage(
          err instanceof Error
            ? `Could not read "${fileName}": ${err.message}`
            : `Could not read "${fileName}". Make sure it is a valid PDF document.`
        );
      }
    },
    [destroyCurrentDoc]
  );

  const handleSelectFile = useCallback(
    async (file: File) => {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setErrorMessage(`"${file.name}" is not a PDF file. Please upload a .pdf document.`);
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        await runAnalysis(bytes, file.name, file.size);
      } catch {
        setErrorMessage(`Unable to read "${file.name}". Please try selecting the file again.`);
      }
    },
    [runAnalysis]
  );

  const handleTrySample = useCallback(async () => {
    setErrorMessage(null);
    setProgress({
      phase: 'loading',
      currentPage: 0,
      totalPages: 6,
      fileName: 'field-operations-sample.pdf',
    });
    try {
      const sample = await generateSamplePdf();
      await runAnalysis(sample.bytes, sample.fileName, sample.bytes.byteLength);
    } catch {
      setProgress(null);
      setErrorMessage('Could not generate the sample PDF. Please try uploading a file instead.');
    }
  }, [runAnalysis]);

  const handleUploadClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setProgress(null);
    setPendingEncrypted(null);
  };

  const handleReset = () => {
    abortRef.current?.abort();
    destroyCurrentDoc();
    setAnalysis(null);
    setProgress(null);
    setPendingEncrypted(null);
    setErrorMessage(null);
    setActiveSection('overview');
  };

  const handleScrollToHowItWorks = () => {
    const el = document.getElementById('how-it-works');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  // Global window drag-and-drop overlay when a PDF is already open
  useEffect(() => {
    if (!analysis) return;
    let dragCounter = 0;

    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter += 1;
      if (e.dataTransfer?.types.includes('Files')) {
        setGlobalDragOver(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter -= 1;
      if (dragCounter <= 0) {
        dragCounter = 0;
        setGlobalDragOver(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setGlobalDragOver(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) handleSelectFile(file);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [analysis, handleSelectFile]);

  const isBusy = progress !== null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#0F172A]">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleSelectFile(file);
        }}
      />

      <TopBar
        hasDocument={Boolean(analysis && pdfDoc)}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onUploadClick={handleUploadClick}
        onResetClick={handleReset}
        onScrollToHowItWorks={handleScrollToHowItWorks}
        onTrySample={handleTrySample}
        isBusy={isBusy}
      />

      <main className="flex-1">
        {progress ? (
          <AnalysisProgressView progress={progress} onCancel={handleCancel} />
        ) : pendingEncrypted ? (
          <PasswordPrompt
            fileName={pendingEncrypted.fileName}
            incorrect={pendingEncrypted.incorrect}
            onSubmit={(pw) =>
              runAnalysis(
                pendingEncrypted.bytes,
                pendingEncrypted.fileName,
                pendingEncrypted.fileSizeBytes,
                pw
              )
            }
            onCancel={handleCancel}
          />
        ) : analysis && pdfDoc ? (
          <>
            {errorMessage && (
              <div className="mx-auto max-w-[1400px] px-6 pt-5">
                <div
                  role="alert"
                  className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
                >
                  {errorMessage}
                </div>
              </div>
            )}
            <ResultsWorkspace
              analysis={analysis}
              pdfDoc={pdfDoc}
              activeSection={activeSection}
              onSelectSection={setActiveSection}
            />
          </>
        ) : (
          <UploadHero
            onSelectFile={handleSelectFile}
            onUploadClick={handleUploadClick}
            onTrySample={handleTrySample}
            isBusy={isBusy}
            errorMessage={errorMessage}
          />
        )}
      </main>

      <footer className="border-t border-[#E2E6EC] bg-white">
        <div className="mx-auto flex max-w-[1400px] flex-col sm:flex-row items-center justify-between gap-2 px-6 py-5 text-xs text-[#64748B]">
          <span>PageLens — Private client-side PDF image inspection</span>
          <span>Files stay on your device and are never uploaded externally</span>
        </div>
      </footer>

      {globalDragOver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 backdrop-blur-xs p-6 pointer-events-none">
          <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-[#1D4ED8] bg-white px-12 py-10 shadow-xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1D4ED8]">
              <FileUp className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="font-display text-lg font-semibold text-[#0F172A]">
              Drop PDF to replace current document
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
