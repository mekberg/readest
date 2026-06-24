'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MdClose } from 'react-icons/md';
import { Loader2Icon, RefreshCwIcon, SparklesIcon } from 'lucide-react';

import { useTranslation } from '@/hooks/useTranslation';
import { useSettingsStore } from '@/store/settingsStore';
import { useBookDataStore } from '@/store/bookDataStore';
import { useReaderStore } from '@/store/readerStore';
import { useBookProgress } from '@/store/readerProgressStore';
import { streamRecap, type RecapContext } from '@/services/ai';
import { extractTextFromDocument } from '@/services/ai/utils/chunker';
import { cn } from '@/utils/tailwind';

interface CatchUpPanelProps {
  bookKey: string;
  onClose: () => void;
}

type Status = 'idle' | 'loading' | 'done' | 'error';

const CatchUpPanel: React.FC<CatchUpPanelProps> = ({ bookKey, onClose }) => {
  const _ = useTranslation();
  const { settings } = useSettingsStore();
  const getBookData = useBookDataStore((s) => s.getBookData);
  const getView = useReaderStore((s) => s.getView);
  const progress = useBookProgress(bookKey);
  const bookData = getBookData(bookKey);

  const aiSettings = settings?.aiSettings;
  const [status, setStatus] = useState<Status>('idle');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  // Get the text the reader currently sees, format-agnostically.
  const readVisiblePageText = useCallback(async (): Promise<string> => {
    const MAX_PAGE_TEXT = 8000;
    // EPUB / reflowable: the relocate range is exactly the visible page.
    const rangeText = progress?.range?.toString()?.trim();
    if (rangeText) return rangeText.slice(0, MAX_PAGE_TEXT);

    // PDF / fixed-layout: the relocate range is empty, so read the text from
    // the currently rendered document (e.g. the pdf.js text layer) instead.
    try {
      const renderer = getView(bookKey)?.renderer;
      const contents = renderer?.getContents?.() ?? [];
      const primary = contents.find((c) => c.index === renderer?.primaryIndex) ?? contents[0];
      if (primary?.doc) {
        const text = extractTextFromDocument(primary.doc).trim();
        if (text) return text.slice(0, MAX_PAGE_TEXT);
      }
    } catch {
      // ignore — fall through to an empty page text
    }
    return '';
  }, [progress, getView, bookKey]);

  const generate = useCallback(async () => {
    if (!aiSettings?.enabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('loading');
    setText('');
    setError('');

    const pageText = await readVisiblePageText();
    const ctx: RecapContext = {
      bookTitle: bookData?.book?.title || _('Unknown'),
      authorName: bookData?.book?.author || '',
      chapterTitle: progress?.sectionLabel || '',
      pageCurrent: progress?.pageinfo?.current ?? 0,
      pageTotal: progress?.pageinfo?.total ?? 0,
      pageText,
    };

    try {
      for await (const chunk of streamRecap(aiSettings, ctx, controller.signal)) {
        if (controller.signal.aborted) return;
        setText(chunk);
      }
      if (!controller.signal.aborted) setStatus('done');
    } catch (e) {
      if (controller.signal.aborted) return;
      setError((e as Error).message || _('Something went wrong'));
      setStatus('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiSettings, bookData, progress]);

  // Auto-generate once when the panel opens; abort the stream on close/unmount.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    generate();
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escape closes the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleClose = () => {
    abortRef.current?.abort();
    onClose();
  };

  const isKeyError = status === 'error' && /api key/i.test(error);

  return (
    <div
      role='dialog'
      aria-label={_('Catch Me Up')}
      className={cn(
        'bg-base-100 border-base-200 fixed right-0 top-0 z-[60] flex h-full w-[360px] max-w-[90vw] flex-col border-l shadow-xl',
        'animate-in slide-in-from-right-4 duration-200',
      )}
    >
      {/* Header */}
      <div className='border-base-200 flex h-12 shrink-0 items-center justify-between border-b px-3'>
        <div className='flex items-center gap-2'>
          <SparklesIcon className='text-primary size-4' />
          <span className='text-base-content text-sm font-semibold'>{_('Catch Me Up')}</span>
        </div>
        <button
          type='button'
          onClick={handleClose}
          className='text-base-content/60 hover:bg-base-200 hover:text-base-content flex size-7 items-center justify-center rounded-full transition-colors'
          aria-label={_('Close')}
        >
          <MdClose className='size-4' />
        </button>
      </div>

      {/* Body */}
      <div className='min-h-0 flex-1 overflow-y-auto px-4 py-3'>
        {!aiSettings?.enabled ? (
          <div className='text-base-content/60 flex h-full items-center justify-center text-center text-sm'>
            {_('Enable AI in Settings')}
          </div>
        ) : status === 'error' ? (
          <div className='flex flex-col items-start gap-3'>
            <p className='text-error text-sm'>
              {isKeyError
                ? _(
                    'No AI provider key configured. Add a Claude (or OpenRouter) key in AI Settings.',
                  )
                : error}
            </p>
            <button className='btn btn-outline btn-sm' onClick={generate}>
              <RefreshCwIcon className='mr-1.5 size-3.5' />
              {_('Try Again')}
            </button>
          </div>
        ) : status === 'loading' && !text ? (
          <div className='text-base-content/60 flex h-full flex-col items-center justify-center gap-2 text-sm'>
            <Loader2Icon className='text-primary size-6 animate-spin' />
            {_('Catching you up...')}
          </div>
        ) : (
          <div className='prose prose-sm text-base-content [&_*]:!text-base-content max-w-none text-sm'>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className='border-base-200 flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2'>
        <span className='text-base-content/40 text-[10px] leading-tight'>
          {_('AI recap up to where you are — no spoilers ahead. May contain mistakes.')}
        </span>
        <button
          type='button'
          onClick={generate}
          disabled={!aiSettings?.enabled || status === 'loading'}
          className='text-base-content/60 hover:bg-base-200 hover:text-base-content flex size-7 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40'
          title={_('Regenerate')}
          aria-label={_('Regenerate')}
        >
          <RefreshCwIcon className={cn('size-4', status === 'loading' && 'animate-spin')} />
        </button>
      </div>
    </div>
  );
};

export default CatchUpPanel;
