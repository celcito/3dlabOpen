import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { PencilCaseProject } from '../types/pencilCase';
import { DEFAULT_PENCIL_CASE_PROJECT } from '../lib/pencilCase/presets';
import { loadLastPencilCaseSession, saveLastPencilCaseSession } from '../lib/pencilCase/storage';
import { exportPencilCaseToSTL, exportPencilCaseTo3MF } from '../lib/pencilCase/exporters';
import { ensurePencilCaseFonts } from '../lib/pencilCase/contourBuilder';
import { downloadBlob } from '../utils/exportStl';
import { EstojoPersonalizadoControls } from '../components/EstojoPersonalizadoControls';

function safeName(project: PencilCaseProject): string {
  return project.name.text.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'estojo';
}

export default function EstojoPersonalizadoCreator() {
  const [project, setProject] = useState<PencilCaseProject>(() =>
    loadLastPencilCaseSession(DEFAULT_PENCIL_CASE_PROJECT)
  );
  const [isExporting, setIsExporting] = useState(false);

  // Salva a configuração atual no navegador
  useEffect(() => {
    const timer = window.setTimeout(() => saveLastPencilCaseSession(project), 350);
    return () => window.clearTimeout(timer);
  }, [project]);

  const handleExportSTL = useCallback(
    async (part: 'all' | 'base' | 'lid') => {
      try {
        await ensurePencilCaseFonts(project.name);
        const blob = exportPencilCaseToSTL(project, part);
        const suffix = part === 'base' ? 'base' : part === 'lid' ? 'tampa' : 'completo';
        downloadBlob(blob, `Estojo_Infantil_${safeName(project)}_${suffix}.stl`);
      } catch (err) {
        console.error('Erro ao exportar STL do estojo:', err);
      }
    },
    [project]
  );

  const handleExport3MF = useCallback(async () => {
    if (isExporting) return;
    flushSync(() => setIsExporting(true));
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 0));
      setTimeout(resolve, 250);
    });
    try {
      await ensurePencilCaseFonts(project.name);
      const blob = await exportPencilCaseTo3MF(project);
      downloadBlob(blob, `Estojo_Infantil_${safeName(project)}_multicolor.3mf`);
    } catch (err) {
      console.error('Erro ao exportar 3MF do estojo:', err);
    } finally {
      setIsExporting(false);
    }
  }, [project, isExporting]);

  return (
    <EstojoPersonalizadoControls
      project={project}
      setProject={setProject}
      onExportSTL={handleExportSTL}
      onExport3MF={handleExport3MF}
      isExporting={isExporting}
    />
  );
}
