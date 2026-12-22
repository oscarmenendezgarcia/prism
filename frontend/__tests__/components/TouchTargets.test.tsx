/**
 * Las dos decisiones de Oscar del 22/12/2026 sobre el tablero vacío y el móvil:
 * sin la etiqueta que iba encima del título, y filas de filtro y pestañas de columna de 44 px
 * con las listas mostrando cinco filas enteras.
 *
 * Las alturas se midieron en el navegador (workspace/emil/decisiones: 28→44 px en las filas,
 * 38→44 en las pestañas, 924→1300 px de contenido y 20 filas a la vista). Lo que estos tests
 * fijan es que esas alturas salen de los tokens, y de dónde salen dentro de la hoja: jsdom no
 * carga index.css, así que aquí no se mide ningún píxel — eso lo sigue haciendo shoot.cjs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { render, screen } from '@testing-library/react';
import { BoardEmptyState } from '../../src/components/board/BoardEmptyState';
import { ColumnTabBar } from '../../src/components/board/ColumnTabBar';
import { Board } from '../../src/components/board/Board';
import { FilterPanel } from '../../src/components/layout/FilterPanel';
import { useAppStore } from '../../src/stores/useAppStore';
import { useDragStore } from '../../src/stores/useDragStore';
import type { Status } from '../../src/types';

vi.mock('../../src/api/client', () => ({
  getLabels: vi.fn().mockResolvedValue(['beta']),
  getWorkerHarnesses: vi.fn().mockResolvedValue([{ id: 'claude-code', label: 'Claude Code' }]),
  getUsers: vi.fn().mockResolvedValue([]),
  getSpaces: vi.fn(), getTasks: vi.fn(), getBoard: vi.fn(), getTaskForPanel: vi.fn().mockResolvedValue(null),
  createTask: vi.fn(), moveTask: vi.fn(), deleteTask: vi.fn(),
  createSpace: vi.fn(), renameSpace: vi.fn(), deleteSpace: vi.fn(), getAttachmentContent: vi.fn(),
}));

const STATUSES: Status[] = [
  { id: 'todo', name: 'To do', category: 'todo' },
  { id: 'in-progress', name: 'In progress', category: 'in-progress' },
  { id: 'done', name: 'Done', category: 'done' },
];

const SPACE = { id: 'space-1', name: 'Space', statuses: STATUSES, createdAt: '', updatedAt: '' };

const TASKS = {
  todo: [{ id: 't1', title: 'Task One', type: 'chore' as const, statusId: 'todo', category: 'todo' as const, createdAt: '', updatedAt: '' }],
  'in-progress': [],
  done: [],
};

describe('BoardEmptyState — sin la etiqueta de encima del título', () => {
  it('no dice «Getting started» antes de «Your board is empty»', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.queryByText('Getting started')).not.toBeInTheDocument();
    // El título y su subtítulo siguen ahí, y el aria-labelledby sigue apuntando a él.
    const section = screen.getByRole('region', { name: 'Your board is empty' });
    expect(section).toBeInTheDocument();
    expect(section.querySelector('#onboarding-title')).not.toBeNull();
    expect(screen.getByText(/Three steps to your first task/i)).toBeInTheDocument();
  });

  it('lo que queda encima del título es el propio bloque, no un párrafo suelto', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    const title = document.querySelector('#onboarding-title');
    expect(title?.previousElementSibling).toBeNull();
  });
});

describe('ColumnTabBar — la altura sale del token', () => {
  it('cada pestaña usa h-col-tab, sin un número suelto', () => {
    render(
      <ColumnTabBar statuses={STATUSES} activeColumn="todo" taskCounts={{ todo: 2, 'in-progress': 1, done: 0 } as never} onSelect={() => {}} />,
    );
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    for (const tab of tabs) {
      expect(tab.className).toContain('h-col-tab');
      // Cualquier altura arbitraria —en px o en rem— sacaría la pestaña del token.
      expect(tab.className).not.toMatch(/h-\[/);
    }
  });

  it('el tablero solo enseña las pestañas en el móvil, que es cuando valen 44 px', () => {
    useAppStore.setState({ tasks: TASKS, activeSpaceId: 'space-1', spaces: [SPACE], filters: {}, moveTask: vi.fn(), openCreateModal: vi.fn() });
    useDragStore.getState().resetDrag();
    render(<Board />);
    const tablist = screen.getByRole('tablist', { name: 'Kanban columns' });
    expect(tablist.parentElement?.className).toContain('sm:hidden');
    expect(tablist.querySelector('button[role="tab"]')?.className).toContain('h-col-tab');
  });
});

describe('FilterPanel — filas y listas desde los tokens', () => {
  beforeEach(() => {
    useAppStore.setState({
      activeSpaceId: 'space-1',
      spaces: [SPACE],
      filters: {},
      epics: [],
    });
  });

  function openPanel() {
    render(<FilterPanel onClose={() => {}} anchorRef={{ current: null }} />);
    return screen.getByTestId('filter-panel');
  }

  it('cada fila de opción mide lo que dice --spacing-filter-row', () => {
    const panel = openPanel();
    // Las filas de opción son las de cada fieldset; la del campo de texto no es una fila.
    const rows = Array.from(panel.querySelectorAll('fieldset label'));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.className).toContain('min-h-filter-row');
      expect(row.className).not.toMatch(/min-h-\[/);
    }
    expect(panel.querySelectorAll('.min-h-7').length).toBe(0);
  });

  it('cada lista se corta en --spacing-filter-list', () => {
    const panel = openPanel();
    const lists = Array.from(panel.querySelectorAll('fieldset > div.overflow-y-auto'));
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) {
      expect(list.className).toContain('max-h-filter-list');
      expect(list.className).not.toMatch(/max-h-\[/);
    }
    expect(panel.querySelectorAll('.max-h-36').length).toBe(0);
  });
});

describe('Los tokens del móvil', () => {
  // jsdom pone import.meta.url en http, así que la hoja se lee desde la raíz del proyecto.
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
  // Acotadas al bloque: un valor igual escrito en otro sitio de la hoja no vale.
  const theme = css.match(/@theme\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
  const phone = css.match(/@media \(width < 40rem\)\s*\{\s*:root\s*\{([^}]*)\}/)?.[1] ?? '';

  it('existen en @theme con la medida de escritorio', () => {
    expect(theme).toMatch(/--spacing-filter-row:\s+1\.75rem/);   // 28px
    expect(theme).toMatch(/--spacing-col-tab:\s+2\.375rem/);     // 38px
    expect(theme).toMatch(/--spacing-filter-list:\s+9rem/);      // 144px ≈ cinco de 28
  });

  it('el móvil los sube a 44 px y a 220 px (cinco filas de 44, sin cortar)', () => {
    expect(phone).not.toBe('');
    expect(phone).toMatch(/--spacing-filter-row:\s+2\.75rem/);
    expect(phone).toMatch(/--spacing-col-tab:\s+2\.75rem/);
    expect(phone).toMatch(/--spacing-filter-list:\s+13\.75rem/);
  });

  it('--spacing-touch es el pulgar, 44 px, y no cambia con el ancho', () => {
    expect(theme).toMatch(/--spacing-touch:\s+2\.75rem/);
    expect(phone).not.toMatch(/--spacing-touch/);
  });
});

/**
 * El resto de lo que se toca en el móvil (la tarjeta abierta, sus documentos, la Biblioteca, la
 * página de un documento y los filtros guardados): al menos 44 px solo por debajo de sm (`max-sm:`,
 * la misma frontera de 40rem que el bloque de arriba); en el escritorio cada control conserva su
 * tamaño. Se barren todos los controles de esos ficheros, así que uno nuevo sin el pulgar falla
 * aquí. Los tamaños de verdad se miden en el navegador (workspace/emil/tactil-beta.cjs).
 */
describe('Lo que se toca en el móvil mide al menos un pulgar', () => {
  const FILES = [
    'components/board/TaskDetailPanel.tsx', 'components/board/CommentsSection.tsx', 'components/board/ChildIssues.tsx',
    'components/board/DependsOnSection.tsx', 'components/artifacts/IssueArtifacts.tsx', 'components/artifacts/ArtifactsView.tsx',
    'components/artifacts/ArtifactPage.tsx', 'components/layout/SavedFilters.tsx',
  ];
  const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');

  /** Las cadenas de una constante del fichero, juntas (aunque se escriba en varias líneas con +). */
  function constant(src: string, name: string): string {
    const found = new RegExp(`const ${name}\\s*=([^;]*);`).exec(src);
    if (!found) return '';
    const alias = /^\s*([A-Z_]+)\s*$/.exec(found[1]);
    if (alias) return constant(src, alias[1]);
    // Sus cadenas, y las constantes que mete con ${…}.
    const strings = [...found[1].matchAll(/'([^']*)'|`([^`]*)`/g)].map((m) => m[1] ?? m[2]).join(' ');
    const inner = [...found[1].matchAll(/\$\{([A-Z_]+)\}/g)].map((m) => constant(src, m[1])).join(' ');
    return `${strings} ${inner}`;
  }

  /** Cada control del fichero: su línea, su etiqueta y sus clases, con las constantes que usa ya resueltas. */
  function controls(file: string) {
    const src = read(file);
    const out: Array<{ at: string; tag: string; attrs: string; classes: string }> = [];
    for (const m of src.matchAll(/<(button|select|input|textarea|a|Button|Select)\b(?=[\s>])/g)) {
      // Lo que nombra una etiqueta en un comentario no es un control.
      const line = src.slice(src.lastIndexOf('\n', m.index!) + 1, m.index!);
      if (/^\s*(\/\/|\*|\/\*)/.test(line) || line.includes('{/*')) continue;
      // La etiqueta llega hasta la siguiente que se abre en otra línea.
      const rest = src.slice(m.index! + 1, m.index! + 1200);
      const next = /\n\s*<[A-Za-z/{]/.exec(rest);
      const attrs = src.slice(m.index!, m.index! + 1 + (next ? next.index : rest.length));
      const literal = /className=\{?[`"']([^`"']*)/.exec(attrs)?.[1] ?? '';
      const named = [...attrs.matchAll(/className=\{([A-Z_]+)\}|\$\{([A-Z_]+)\}/g)].map((n) => constant(src, n[1] ?? n[2])).join(' ');
      out.push({ at: `${file}:${src.slice(0, m.index).split('\n').length}`, tag: m[1], attrs, classes: `${literal} ${named}` });
    }
    return out;
  }

  /** Lo que no tiene que llegar a 44 px por sí mismo, y por qué. */
  function exempt(c: { attrs: string; classes: string }): string | null {
    if (/type="file"/.test(c.attrs) && /className="hidden"/.test(c.attrs)) return 'input de fichero oculto: se abre desde un botón';
    if (/type="(checkbox|radio)"/.test(c.attrs)) return 'casilla: se toca su <label>, que sí mide 44';
    if (/\$\{BAR_BUTTON\}/.test(c.attrs)) return 'botón de la barra del tablero: fuera de este cambio';
    if (/text-\[13\.5px\] font-bold text-text-primary truncate text-left/.test(c.classes)) return 'nombre en la tabla de la Biblioteca, que solo se ve desde md';
    return null;
  }

  it('cada control de esas pantallas lleva max-sm:min-h-touch, salvo los exentos con su motivo', () => {
    const missing: string[] = [];
    let seen = 0;
    for (const file of FILES) {
      for (const c of controls(file)) {
        if (exempt(c)) continue;
        seen++;
        if (!c.classes.includes('max-sm:min-h-touch')) missing.push(`${c.at} <${c.tag}>`);
      }
    }
    expect(missing).toEqual([]);
    expect(seen).toBeGreaterThan(40);
  });

  it('las casillas exentas están dentro de una etiqueta de 44 px', () => {
    for (const [file, input] of [
      ['components/board/TaskDetailPanel.tsx', 'id="detail-agents-allowed"'],
      ['components/layout/SavedFilters.tsx', 'checked={!shared}'],
      ['components/layout/SavedFilters.tsx', 'checked={shared}'],
    ]) {
      const src = read(file);
      const label = src.lastIndexOf('<label', src.indexOf(input));
      expect(src.slice(label, src.indexOf('>', label)), `${file} ${input}`).toContain('max-sm:min-h-touch');
    }
  });

  const SQUARE: Array<[string, string]> = [
    ['components/board/TaskDetailPanel.tsx', 'aria-label="Close issue detail"'],
    ['components/board/TaskDetailPanel.tsx', 'aria-label="Copy link to this issue"'],
    ['components/board/TaskDetailPanel.tsx', 'aria-label="Make it an issue of its own"'],
    ['components/board/CommentsSection.tsx', "aria-label={comment.resolved ? 'Mark as unresolved' : 'Resolve'}"],
    ['components/board/DependsOnSection.tsx', 'aria-label="Add dependency"'],
    ['components/board/DependsOnSection.tsx', 'onClick={() => handleRemove(depId)}'],
    ['components/artifacts/ArtifactPage.tsx', 'aria-label="Read the document"'],
    ['components/layout/SavedFilters.tsx', 'aria-label={`Rename ${one.name}`}'],
    ['components/layout/SavedFilters.tsx', 'aria-label={`Delete ${one.name}`}'],
  ];

  it.each(SQUARE)('%s — %s: un icono solo, 44 × 44 px en el móvil', (file, marker) => {
    const control = controls(file).find((c) => c.attrs.includes(marker));
    expect(control, marker).toBeDefined();
    expect(control!.classes).toContain('max-sm:min-h-touch');
    expect(control!.classes).toContain('max-sm:min-w-touch');
  });

  it('el pulgar solo entra con max-sm:, nunca sin prefijo ni con otro', () => {
    for (const file of FILES) {
      const uses = read(file).match(/[\w:[\]()-]*(?:min-[hw]|size|[hw])-touch\b/g) ?? [];
      for (const use of uses) expect(use, file).toMatch(/^max-sm:min-[hw]-touch$/);
    }
  });

  it('el campo de la tarjeta: en el móvil 44 px; los 36 px de un puntero grueso, solo desde sm', () => {
    const field = constant(read('components/board/TaskDetailPanel.tsx'), 'DETAIL_FIELD_BASE');
    expect(field).toContain('max-sm:min-h-touch');
    expect(field).toContain('sm:[@media(pointer:coarse)]:min-h-9');
    expect(field).not.toMatch(/(?<!sm:)\[@media\(pointer:coarse\)\]:min-h-9/);
  });

  it('lo que tiene fondo conserva su tamaño a la vista: el resto de los 44 px es borde transparente', () => {
    const filled: Array<[string, string]> = [
      ['components/board/TaskDetailPanel.tsx', 'data-testid="detail-key"'],
      ['components/board/TaskDetailPanel.tsx', 'id="detail-type"'],
      ['components/board/TaskDetailPanel.tsx', 'data-testid={`activity-tab-${tab}`}'],
      ['components/artifacts/ArtifactsView.tsx', 'data-testid={`artifacts-filter-${id}`}'],
      ['components/artifacts/IssueArtifacts.tsx', 'id="issue-source-link"'],
    ];
    for (const [file, marker] of filled) {
      const control = controls(file).find((c) => c.attrs.includes(marker));
      expect(control, marker).toBeDefined();
      expect(control!.classes, marker).toContain('max-sm:bg-clip-padding');
      expect(control!.classes, marker).toMatch(/max-sm:border-y-\d+/);
      expect(control!.classes, marker).toMatch(/border-transparent/);
    }
  });
});
