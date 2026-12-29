"use client";

// Erro de leitura (Supabase fora, timeout) em qualquer tela: mensagem da dash no lugar da tela
// padrão do Next. A mensagem do erro não vai para a tela (pode ter detalhe interno).
export default function Erro({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-5xl flex-col items-start gap-3 rounded-xl border bg-[var(--color-surface)] p-5">
      <h1 className="text-xl">Não foi possível carregar esta tela</h1>
      <p className="text-sm text-[var(--color-muted)]">A leitura dos dados falhou. Tente de novo em alguns segundos.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-[#231108]"
      >
        Tentar de novo
      </button>
    </div>
  );
}
