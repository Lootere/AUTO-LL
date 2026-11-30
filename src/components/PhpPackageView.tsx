import { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileCode2, FolderTree } from 'lucide-react';
import { apiRequest } from '../api/client';

interface FileMeta {
  path: string;
  size: number;
}

export function PhpPackageView({ onBack }: { onBack?: () => void }) {
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('database/schema.sql');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ files: FileMeta[]; content: string | null }>(
      `/api/package/files?file=${encodeURIComponent(selectedPath)}`
    )
      .then((res) => {
        setFiles(res.files);
        setContent(res.content || '');
      })
      .finally(() => setLoading(false));
  }, [selectedPath]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              cPanel PHP 8.2+ &amp; MySQL Source Package
            </h2>
            <p className="text-xs text-slate-400">
              {files.length} production files including public_html/, private/ services, cron/, and 14-table schema.sql
            </p>
          </div>
        </div>
        <a
          href="/api/package/download"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>Download Complete ZIP</span>
        </a>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 surface-elevated rounded-xl p-3 max-h-[620px] overflow-y-auto space-y-1">
          <div className="px-2 py-1.5 text-xs font-semibold text-slate-400 flex items-center gap-2">
            <FolderTree className="w-3.5 h-3.5 text-blue-400" />
            <span>Package Tree</span>
          </div>
          {files.map((f) => (
            <button
              key={f.path}
              type="button"
              onClick={() => setSelectedPath(f.path)}
              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-mono-num flex items-center justify-between gap-2 transition-colors ${
                selectedPath === f.path
                  ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                  : 'text-slate-300 hover:bg-slate-800/60'
              }`}
            >
              <span className="truncate">{f.path}</span>
              <span className="text-[11px] text-slate-500 shrink-0">{(f.size / 1024).toFixed(1)}K</span>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 surface-elevated rounded-xl overflow-hidden flex flex-col max-h-[620px]">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-[#0B1222]">
            <span className="inline-flex items-center gap-2 text-xs font-mono-num text-blue-300">
              <FileCode2 className="w-4 h-4" />
              <span>{selectedPath}</span>
            </span>
          </div>
          <pre className="p-4 text-xs font-mono-num text-slate-200 overflow-auto flex-1 leading-relaxed">
            {loading ? 'Loading file...' : content}
          </pre>
        </div>
      </div>
    </div>
  );
}
