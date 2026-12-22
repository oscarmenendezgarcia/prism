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
 * El resto de lo que se toca en el móvil (la tarjeta abierta, la Biblioteca, el documento y los
 * filtros guardados): al menos 44 px solo por debajo de sm (`max-sm:`, la misma frontera de 40rem
 * que el bloque de arriba), y en el escritorio cada control con su tamaño de siempre. Medido en el
 * navegador con workspace/emil/tactil-beta.cjs; aquí se fija de dónde sale.
 */
describe('Lo que se toca en el móvil mide al menos un pulgar', () => {
  const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
  /** Las clases de la etiqueta JSX donde aparece `marker`, o de la constante que se llama así. */
  function classesAt(file: string, marker: string): string {
    const src = read(file);
    const at = src.indexOf(marker);
    if (at === -1) throw new Error(`${marker} no está en ${file}`);
    // Una constante, aunque se escriba en varias líneas con +: todas sus cadenas juntas.
    const constant = new RegExp(`const ${marker}\\s*=([^;]*);`).exec(src);
    if (constant) return [...constant[1].matchAll(/'([^']*)'/g)].map((m) => m[1]).join('');
    const tag = src.lastIndexOf('<', at);
    const found = /className=\{?[`"']([^`"']*)/.exec(src.slice(tag, at + 700));
    if (!found) throw new Error(`sin className junto a ${marker} en ${file}`);
    return found[1];
  }

  const TALL: Array<[string, string]> = [
    // La tarjeta abierta (la hoja inferior en el móvil)
    ['components/board/TaskDetailPanel.tsx', 'data-testid="detail-key"'],
    ['components/board/TaskDetailPanel.tsx', 'aria-label="Issue title"'],
    ['components/board/TaskDetailPanel.tsx', 'DETAIL_FIELD_BASE'],
    ['components/board/TaskDetailPanel.tsx', 'h-[21px] max-sm'],
    ['components/board/TaskDetailPanel.tsx', 'flex items-center gap-2 text-xs text-text-primary cursor-pointer'],
    ['components/board/TaskDetailPanel.tsx', 'data-testid="edit-description"'],
    ['components/board/TaskDetailPanel.tsx', 'data-testid={`activity-tab-${tab}`}'],
    ['components/board/CommentsSection.tsx', 'aria-label="Write a comment"'],
    ['components/board/ChildIssues.tsx', 'data-testid="add-child-issue"'],
    // Los documentos de la tarjeta (IssueArtifacts:18, 129, 177 y el «Replace…»)
    ['components/artifacts/IssueArtifacts.tsx', 'SMALL_ACTION'],
    ['components/artifacts/IssueArtifacts.tsx', 'flex items-center justify-between gap-2 min-h-7'],
    ['components/artifacts/IssueArtifacts.tsx', 'h-7 max-sm:min-h-touch max-w-[9rem]'],
    ['components/artifacts/IssueArtifacts.tsx', 'ml-auto inline-flex items-center min-h-7'],
    ['components/artifacts/IssueArtifacts.tsx', "'Add result'"],
    // La Biblioteca y la página de un documento
    ['components/artifacts/ArtifactsView.tsx', 'data-testid={`artifacts-filter-${id}`}'],
    ['components/artifacts/ArtifactsView.tsx', "'Upload'"],
    ['components/artifacts/ArtifactPage.tsx', 'data-testid="artifact-back"'],
    // Los filtros guardados (SavedFilters:220, 233, 244, 253 y la confirmación)
    ['components/layout/SavedFilters.tsx', 'data-testid="saved-filter"'],
    ['components/layout/SavedFilters.tsx', 'h-8 max-sm:min-h-touch pl-2'],
    ['components/layout/SavedFilters.tsx', '>Keep<'],
    ['components/layout/SavedFilters.tsx', '>Delete<'],
  ];
  const SQUARE: Array<[string, string]> = [
    ['components/board/TaskDetailPanel.tsx', 'aria-label="Close issue detail"'],
    ['components/board/TaskDetailPanel.tsx', 'aria-label="Copy link to this issue"'],
    ['components/board/DependsOnSection.tsx', 'aria-label="Add dependency"'],
    ['components/artifacts/ArtifactPage.tsx', 'ICON_BUTTON'],
    ['components/layout/SavedFilters.tsx', 'aria-label={`Rename ${one.name}`}'],
    ['components/layout/SavedFilters.tsx', 'aria-label={`Delete ${one.name}`}'],
  ];

  it.each(TALL)('%s — %s: 44 px de alto en el móvil', (file, marker) => {
    // Un Button cuyo texto es el marcador: sus clases son las del <Button que lo abre.
    const classes = marker.startsWith('>') || marker.startsWith("'")
      ? (() => { const src = read(file); const at = src.indexOf(marker); const open = src.lastIndexOf('<Button', at); return /className="([^"]*)"/.exec(src.slice(open, at))?.[1] ?? ''; })()
      : classesAt(file, marker);
    expect(classes).toContain('max-sm:min-h-touch');
  });

  it.each(SQUARE)('%s — %s: 44 × 44 px en el móvil', (file, marker) => {
    const classes = classesAt(file, marker);
    expect(classes).toContain('max-sm:min-h-touch');
    expect(classes).toContain('max-sm:min-w-touch');
  });

  it('en el escritorio nada cambia: el pulgar solo entra con max-sm:', () => {
    const files = [
      'components/board/TaskDetailPanel.tsx', 'components/board/CommentsSection.tsx', 'components/board/ChildIssues.tsx',
      'components/board/DependsOnSection.tsx', 'components/artifacts/IssueArtifacts.tsx', 'components/artifacts/ArtifactsView.tsx',
      'components/artifacts/ArtifactPage.tsx', 'components/layout/SavedFilters.tsx',
    ];
    for (const file of files) {
      const bare = read(file).match(/(?<![\w:-])(?:min-[hw]|size|[hw])-touch\b/g) ?? [];
      expect(bare, file).toEqual([]);
    }
  });

  it('el campo de la tarjeta: en el móvil 44 px; los 36 px de un puntero grueso, solo desde sm', () => {
    const field = classesAt('components/board/TaskDetailPanel.tsx', 'DETAIL_FIELD_BASE');
    expect(field).toContain('sm:[@media(pointer:coarse)]:min-h-9');
    expect(field).not.toMatch(/(?<!sm:)\[@media\(pointer:coarse\)\]:min-h-9/);
  });

  it('los chips con fondo conservan su tamaño a la vista: el resto de los 44 px es borde transparente', () => {
    for (const marker of ['data-testid="detail-key"', 'h-[21px] max-sm']) {
      const classes = classesAt('components/board/TaskDetailPanel.tsx', marker);
      expect(classes).toContain('max-sm:bg-clip-padding');
      expect(classes).toContain('max-sm:border-transparent');
      expect(classes).toMatch(/max-sm:border-y-\d+/);
    }
  });
});
