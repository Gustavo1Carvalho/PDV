"use client";

import { useEffect, useRef, useState } from "react";
import { CameraIcon, CameraOffIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FORMATOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"] as const;

type Detector = { detect: (fonte: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/**
 * Detector de código de barras: usa o nativo do navegador quando existe
 * (Chrome no Android) e, senão, o ZXing em WebAssembly (Safari/iPhone/iPad),
 * servido pelo nosso domínio (public/vendor).
 */
async function criarDetector(): Promise<Detector> {
  const nativo = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (nativo) {
    try {
      const suportados = await nativo.getSupportedFormats();
      const formats = FORMATOS.filter((f) => suportados.includes(f));
      if (formats.length) return new nativo({ formats });
    } catch {}
  }
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/vendor/zxing_reader.wasm" : prefix + path) },
  });
  return new BarcodeDetector({ formats: [...FORMATOS] });
}

/** true quando o aparelho tem câmera e o endereço é seguro (https/localhost). */
export function useTemCamera() {
  const [tem, setTem] = useState(false);
  useEffect(() => {
    if (!window.isSecureContext || !navigator.mediaDevices?.enumerateDevices) return;
    let ativo = true;
    const verificar = () =>
      navigator.mediaDevices
        .enumerateDevices()
        .then((d) => ativo && setTem(d.some((x) => x.kind === "videoinput")))
        .catch(() => {});
    verificar();
    navigator.mediaDevices.addEventListener?.("devicechange", verificar);
    return () => {
      ativo = false;
      navigator.mediaDevices.removeEventListener?.("devicechange", verificar);
    };
  }, []);
  return tem;
}

export function BotaoCamera({ onClick }: { onClick: () => void }) {
  const tem = useTemCamera();
  if (!tem) return null; // computador sem câmera: o botão some
  return (
    <Button type="button" variant="outline" size="icon-lg" className="size-12 shrink-0" onClick={onClick} aria-label="Ler código de barras com a câmera" title="Ler com a câmera">
      <CameraIcon className="size-5" />
    </Button>
  );
}

export function CameraDialog({ aberto, onCodigo, onClose }: { aberto: boolean; onCodigo: (codigo: string) => void; onClose: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-3 p-4 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ler com a câmera</DialogTitle>
          <DialogDescription>Aponte para o código de barras do produto, de perto e com luz.</DialogDescription>
        </DialogHeader>
        {aberto && <Visor onCodigo={onCodigo} />}
      </DialogContent>
    </Dialog>
  );
}

function Visor({ onCodigo }: { onCodigo: (codigo: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const cb = useRef(onCodigo);
  useEffect(() => {
    cb.current = onCodigo;
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let encerrado = false;

    async function iniciar() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (encerrado || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const detector = await criarDetector();

        const ler = async () => {
          if (encerrado || !video.current) return;
          try {
            if (video.current.readyState >= 2) {
              const achados = await detector.detect(video.current);
              const codigo = achados.find((a) => a.rawValue)?.rawValue;
              if (codigo && !encerrado) {
                encerrado = true;
                navigator.vibrate?.(60);
                cb.current(codigo.trim());
                return;
              }
            }
          } catch {}
          timer = setTimeout(ler, 200);
        };
        ler();
      } catch (e) {
        const nome = (e as DOMException)?.name;
        setErro(
          nome === "NotAllowedError"
            ? "A câmera foi bloqueada. Permita o acesso à câmera nas configurações do navegador e tente de novo."
            : nome === "NotFoundError" || nome === "OverconstrainedError"
              ? "Nenhuma câmera encontrada neste aparelho."
              : nome === "NotReadableError"
                ? "A câmera está sendo usada por outro aplicativo. Feche-o e tente de novo."
                : "Não foi possível abrir a câmera.",
        );
      }
    }
    iniciar();

    return () => {
      encerrado = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  if (erro) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl bg-muted px-4 py-8 text-center text-sm">
        <CameraOffIcon className="size-8 text-muted-foreground" />
        <p>{erro}</p>
      </div>
    );
  }

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-black">
      <video ref={video} className="size-full object-cover" playsInline muted aria-label="Imagem da câmera" />
      {/* Guia de enquadramento */}
      <div className="pointer-events-none absolute inset-x-8 top-1/2 h-28 -translate-y-1/2 rounded-lg border-2 border-white/80 shadow-[0_0_0_9999px_rgb(0_0_0/0.35)]">
        <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-brand" />
      </div>
    </div>
  );
}
