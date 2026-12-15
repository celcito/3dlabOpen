import React from 'react';
import { X, Lightbulb } from 'lucide-react';

interface PrintTipsCardProps {
  activeMode: string;
  onOpenFullTips: () => void;
}

export const PrintTipsCard: React.FC<PrintTipsCardProps> = ({ onOpenFullTips }) => {
  return (
    <button
      type="button"
      onClick={onOpenFullTips}
      className="w-full p-3 rounded-xl border border-neutral-800 bg-neutral-900/60 hover:bg-neutral-900 transition-colors flex items-start gap-2.5 text-left cursor-pointer"
    >
      <Lightbulb className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
      <div className="space-y-0.5">
        <span className="text-[11px] font-bold text-neutral-200 block">Dicas de Impressão</span>
        <span className="text-[10px] text-neutral-400 leading-snug block">
          Veja espessuras, camadas e orientação recomendadas para a peça.
        </span>
      </div>
    </button>
  );
};

interface PrintTipsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeMode: string;
}

export const PrintTipsModal: React.FC<PrintTipsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-950 p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-neutral-100">Dicas de Impressão</span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <ul className="text-xs text-neutral-300 space-y-2 list-disc pl-4">
          <li>Imprima com a face graduada para cima para um relevo nítido.</li>
          <li>Use uma altura de camada de 0,12 a 0,2 mm para leitura clara dos traços.</li>
          <li>Marque as graduações em cor contrastante para facilitar a leitura.</li>
          <li>Verifique a espessura da peça para garantir rigidez suficiente.</li>
        </ul>
      </div>
    </div>
  );
};
