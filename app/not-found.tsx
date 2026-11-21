import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="min-h-screen w-full bg-[#111318] text-[#F4F5F7] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-[#181B22] border border-white/10 p-6 text-center space-y-4">
        <div className="font-mono text-xs tracking-wider uppercase text-[#E2B86B]">
          404 · Страница не найдена
        </div>
        <h1 className="text-xl font-semibold text-[#F4F5F7]">
          Такой страницы нет в студии
        </h1>
        <p className="text-sm text-[#9AA3B2]">
          Вернитесь в рабочее пространство редактора схем для вышивки пайетками.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Открыть студию</span>
        </Link>
      </div>
    </main>
  );
}
