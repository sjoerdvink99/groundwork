import { useCallback, useRef, useState } from "react";
import { Upload } from "lucide-react";

const ACCEPTED_EXTENSIONS = [".pdf", ".docx"];
const ACCEPTED_MIME = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

function acceptsFile(f: File): boolean {
  return (
    ACCEPTED_MIME.includes(f.type) ||
    ACCEPTED_EXTENSIONS.some((ext) => f.name.toLowerCase().endsWith(ext))
  );
}

interface Props {
  onFiles: (files: File[]) => void;
  uploading: boolean;
  uploadProgress: { done: number; total: number } | null;
}

export function DropZone({ onFiles, uploading, uploadProgress }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const files = Array.from(e.dataTransfer.files).filter(acceptsFile);
      if (files.length > 0) onFiles(files);
    },
    [onFiles],
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onClick={() => !uploading && inputRef.current?.click()}
      className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-4 text-center transition-colors ${
        dragOver
          ? "border-primary bg-primary/5"
          : "border-border hover:border-border/80 hover:bg-accent/30"
      } ${uploading ? "cursor-default opacity-70" : ""}`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS.join(",")}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) onFiles(files);
          e.target.value = "";
        }}
      />
      <Upload size={16} className={dragOver ? "text-primary" : "text-muted-foreground"} />
      {uploading && uploadProgress ? (
        <p className="text-[11px] text-muted-foreground">
          Uploading {uploadProgress.done} of {uploadProgress.total}…
        </p>
      ) : (
        <p className="text-[11px] font-medium text-muted-foreground">Drop PDF or DOCX, or click</p>
      )}
    </div>
  );
}
