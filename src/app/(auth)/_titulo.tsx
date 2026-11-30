export function TituloAuth({ titulo, subtitulo }: { titulo: string; subtitulo?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
      {subtitulo && <p className="text-sm text-pretty text-muted-foreground">{subtitulo}</p>}
    </div>
  );
}
