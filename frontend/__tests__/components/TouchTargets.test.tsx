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
import { segment } from '../../src/components/shared/segment';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { render, screen } from '@testing-library/react';
import { BoardEmptyState } from '../../src/components/board/BoardEmptyState';
import { ColumnTabBar } from '../../src/components/board/ColumnTabBar';
import { Board } from '../../src/components/board/Board';
import { FilterPanel } from '../../src/components/layout/FilterPanel';
import { useAppStore } from '../../src/stores/useAppStore';
import { useDragStore } from '../../src/stores/useDragStore';
import { keepFieldFocus } from '../../src/utils/touch';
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
    expect(screen.getByText(/Three steps to start/i)).toBeInTheDocument();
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
 * página de un documento, los filtros guardados, la barra del tablero, las acciones de una tarjeta
 * y la cabecera) llega a un pulgar solo por debajo de sm (`max-sm:`). 44 px es la zona que se toca,
 * no el tamaño que se ve (Oscar, 22/12/2026): `touch-hit` pone una zona invisible de 44 centrada y
 * fuera del layout, `touch-hit-y` lo mismo solo en alto para los que van pegados (segmentos, la fila
 * de acciones), `touch-pad-*` lo hace en un <select> con borde transparente devuelto con margen, y
 * un campo de texto la recibe de su <label>. Solo las filas de una lista de opciones (como las del
 * panel de filtros de #260) se ven de 44. Se barren todos los controles de esos ficheros, así que
 * uno nuevo sin zona falla aquí; los píxeles los mide workspace/emil/touch-hit.cjs (elementFromPoint).
 */
describe('Lo que se toca en el móvil tiene la zona de un pulgar, sin crecer a la vista', () => {
  const FILES = [
    'components/board/TaskDetailPanel.tsx', 'components/board/CommentsSection.tsx', 'components/board/ChildIssues.tsx',
    'components/board/DependsOnSection.tsx', 'components/artifacts/IssueArtifacts.tsx', 'components/artifacts/ArtifactsView.tsx',
    'components/artifacts/ArtifactPage.tsx', 'components/artifacts/NoteField.tsx', 'components/artifacts/NoteMarks.tsx', 'components/artifacts/VersionNews.tsx', 'components/artifacts/NextResult.tsx', 'components/board/ReviewActions.tsx', 'components/layout/SavedFilters.tsx', 'components/board/CardActionMenu.tsx',
    'components/layout/FilterBar.tsx', 'components/layout/Header.tsx', 'components/layout/ForYouButton.tsx', 'components/forYou/ForYou.tsx', 'components/forYou/ForYouCard.tsx', 'components/board/AnswerOptions.tsx', 'components/layout/ThemeToggle.tsx',
    'components/layout/UserMenu.tsx', 'components/modals/SettingsModal.tsx',
  ];
  const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
  const ZONE = /(^|[\s"'`])((max-sm|pointer-coarse):touch-hit(-y|-end|-up|-down|-flat)?|pointer-coarse:touch-pad-(\d+|\[[^\]]+\]))(?=[\s"'`]|$)/;
  const GROWS = /max-sm:min-[hw]-touch/;

  /** Las cadenas de una constante del fichero, juntas (aunque se escriba en varias líneas con +). */
  function constant(src: string, name: string): string {
    const found = new RegExp(`const ${name}\\s*=([^;]*);`).exec(src);
    if (!found) return '';
    const alias = /^\s*([A-Z_]+)\s*$/.exec(found[1]);
    if (alias) return constant(src, alias[1]);
    const strings = [...found[1].matchAll(/'([^']*)'|`([^`]*)`/g)].map((m) => m[1] ?? m[2]).join(' ');
    const inner = [...found[1].matchAll(/\$\{([A-Z_]+)\}/g)].map((m) => constant(src, m[1])).join(' ');
    return `${strings} ${inner}`;
  }

  /** Cada control del fichero: su línea, su etiqueta, sus clases y las de la <label> que lo envuelve. */
  function controls(file: string) {
    const src = read(file);
    const out: Array<{ at: string; tag: string; attrs: string; classes: string; label: string }> = [];
    for (const m of src.matchAll(/<(button|select|input|textarea|a|Button|Select)\b(?=[\s>])/g)) {
      const line = src.slice(src.lastIndexOf('\n', m.index!) + 1, m.index!);
      if (/^\s*(\/\/|\*|\/\*)/.test(line) || line.includes('{/*')) continue;
      const rest = src.slice(m.index! + 1, m.index! + 1200);
      const next = /\n\s*<[A-Za-z/{]/.exec(rest);
      const attrs = src.slice(m.index!, m.index! + 1 + (next ? next.index : rest.length));
      const literal = /className=\{?[`"']([^`"']*)/.exec(attrs)?.[1] ?? '';
      const named = [...attrs.matchAll(/className=\{([A-Z_]+)\}|\$\{([A-Z_]+)\}/g)].map((n) => constant(src, n[1] ?? n[2])).join(' ');
      // La <label> abierta que lo envuelve, si la hay.
      const before = src.slice(0, m.index);
      const open = before.lastIndexOf('<label');
      const label = open >= 0 && before.lastIndexOf('</label>') < open ? src.slice(open, src.indexOf('>', open)) : '';
      out.push({ at: `${file}:${before.split('\n').length}`, tag: m[1], attrs, classes: `${literal} ${named}`, label });
    }
    return out;
  }

  /** Lo que no lleva la zona en sus propias clases, y por qué. */
  function exempt(c: { attrs: string; classes: string; label: string }): string | null {
    if (/type="file"/.test(c.attrs) && /className="hidden"/.test(c.attrs)) return 'input de fichero oculto: se abre desde un botón';
    if (/type="(checkbox|radio)"/.test(c.attrs)) return 'casilla: se toca su <label>';
    if (/\$\{BAR_BUTTON\}/.test(c.attrs)) return 'botón de la barra: la zona va en barButton.ts (abajo)';
    if (/\$\{segment\(/.test(c.attrs)) return 'segmento: la zona va en segment.ts (abajo)';
    if (/text-\[13\.5px\] font-bold text-text-primary truncate text-left/.test(c.classes)) return 'nombre en la tabla de la Biblioteca, que solo se ve desde md';
    if (/hidden md:flex|hidden sm:flex|sm:flex hidden/.test(c.classes)) return 'solo se ve desde sm';
    if (/data-testid="answer-option"/.test(c.attrs) && /min-h-12/.test(c.classes)) return 'respuesta propuesta: mide 48 px en todas partes';
    if (/after:absolute after:-inset-1\.5|data-testid="filter-clear"/.test(c.attrs)) return 'chips de filtro y Clear: van en una fila hidden sm:flex, solo desde sm';
    if (/data-testid="saved-filter-name"/.test(c.attrs) && /max-sm:pb-1 max-sm:-mb-1/.test(c.label)) return 'campo de 36 con su nombre encima en la misma <label>: con 4 px más debajo, la etiqueta llega a 44';
    if (/^(textarea|input)$/.test(c.tag) && ZONE.test(c.label)) return 'campo de texto: la zona es la de su <label>, que lo enfoca';
    return null;
  }

  // Filas de una lista de opciones: se ven de 44, como las del panel de filtros que Oscar aprobó (#260).
  const ROWS: Array<[string, string]> = [
    ['components/layout/SavedFilters.tsx', 'setAppliedId(one.id)'],
    ['components/layout/SavedFilters.tsx', 'aria-label={`Rename ${one.name}`}'],
    ['components/layout/SavedFilters.tsx', 'aria-label={`Delete ${one.name}`}'],
    ['components/layout/SavedFilters.tsx', 'data-testid="save-filter"'],
    ['components/board/DependsOnSection.tsx', 'data-testid="search-result-item"'],
  ];
  const isRow = (file: string, attrs: string) => ROWS.some(([f, marker]) => f === file && attrs.includes(marker));

  it('cada control de esas pantallas tiene la zona del pulgar, salvo los exentos con su motivo', () => {
    const missing: string[] = [];
    let seen = 0;
    for (const file of FILES) {
      for (const c of controls(file)) {
        if (exempt(c)) continue;
        seen++;
        const ok = ZONE.test(c.classes) || (isRow(file, c.attrs) && GROWS.test(c.classes));
        if (!ok) missing.push(`${c.at} <${c.tag}>`);
      }
    }
    expect(missing).toEqual([]);
    expect(seen).toBeGreaterThan(50);
  });

  it('ningún control crece a la vista en el móvil, salvo las filas de una lista de opciones', () => {
    const grown: string[] = [];
    for (const file of FILES) {
      for (const c of controls(file)) if (GROWS.test(c.classes) && !isRow(file, c.attrs)) grown.push(`${c.at} <${c.tag}>`);
    }
    expect(grown).toEqual([]);
  });

  it('el layout del móvil no cambia: ni huecos propios del móvil ni un control pequeño al final de su fila sobre su texto', () => {
    for (const file of FILES) expect(read(file), file).not.toMatch(/max-sm:(gap|space)-/);
    for (const [file, marker] of [
      ['components/board/DependsOnSection.tsx', 'data-testid="remove-dep-btn"'],
      ['components/board/TaskDetailPanel.tsx', 'aria-label="Make it an issue of its own"'],
    ]) {
      const c = controls(file).find((x) => x.attrs.includes(marker));
      expect(c!.classes, marker).toMatch(/(^|\s)max-sm:touch-hit-end(\s|$)/);
    }
  });

  it('una zona no tapa texto que no es del control: crece solo hacia donde no lo hay', () => {
    for (const [file, marker, dir] of [
      ['components/board/TaskDetailPanel.tsx', 'data-testid="edit-description"', 'max-sm:touch-hit-up'],
      ['components/board/DependsOnSection.tsx', 'aria-label="Add dependency"', 'max-sm:touch-hit-up'],
      ['components/artifacts/IssueArtifacts.tsx', 'See the other', 'max-sm:touch-hit-down'],
      ['components/board/DependsOnSection.tsx', 'data-testid="remove-dep-btn"', 'max-sm:touch-hit-flat'],
      ['components/board/TaskDetailPanel.tsx', 'aria-label="Make it an issue of its own"', 'max-sm:touch-hit-flat'],
    ]) {
      const c = controls(file).find((x) => x.attrs.includes(marker));
      expect(c, marker).toBeDefined();
      expect(c!.classes, marker).toContain(dir);
    }
  });

  it('una <label> que da la zona a su campo no le quita el foco al tocar su banda', () => {
    for (const [file, marker] of [
      ['components/board/TaskDetailPanel.tsx', 'id="detail-title"'],
      ['components/board/TaskDetailPanel.tsx', 'id="detail-description"'],
      ['components/board/CommentsSection.tsx', 'aria-label="Write a comment"'],
      ['components/board/DependsOnSection.tsx', 'ref={searchRef}'],
      ['components/board/ChildIssues.tsx', "aria-label={isEpic ? 'New issue title' : 'New sub-task title'}"],
    ]) {
      const c = controls(file).find((x) => x.attrs.includes(marker));
      expect(c!.label, marker).toContain('onMouseDown={keepFieldFocus}');
    }
  });

  it('las filas de opciones que se ven de 44 siguen ahí', () => {
    for (const [file, marker] of ROWS) {
      const control = controls(file).find((c) => c.attrs.includes(marker));
      expect(control, marker).toBeDefined();
      expect(control!.classes, marker).toMatch(GROWS);
    }
  });

  it('las casillas y radios están dentro de una etiqueta que llega al pulgar', () => {
    for (const [file, input] of [
      ['components/board/TaskDetailPanel.tsx', 'id="detail-agents-allowed"'],
      ['components/layout/SavedFilters.tsx', 'checked={!shared}'],
      ['components/layout/SavedFilters.tsx', 'checked={shared}'],
    ]) {
      const c = controls(file).find((x) => x.attrs.includes(input));
      expect(c, `${file} ${input}`).toBeDefined();
      expect(c!.label, `${file} ${input}`).toMatch(/max-sm:(touch-hit|min-h-touch)/);
    }
  });

  it('los campos de texto de la tarjeta reciben la zona de su <label>, sin crecer', () => {
    for (const [file, marker] of [
      ['components/board/TaskDetailPanel.tsx', 'id="detail-title"'],
      ['components/board/TaskDetailPanel.tsx', 'id="detail-description"'],
      ['components/board/CommentsSection.tsx', 'aria-label="Write a comment"'],
      ['components/board/DependsOnSection.tsx', 'ref={searchRef}'],
      ['components/board/ChildIssues.tsx', "aria-label={isEpic ? 'New issue title' : 'New sub-task title'}"],
    ]) {
      const c = controls(file).find((x) => x.attrs.includes(marker));
      expect(c, marker).toBeDefined();
      expect(c!.label, marker).toMatch(ZONE);
      expect(c!.classes, marker).not.toMatch(GROWS);
    }
  });

  it('el título y la descripción conservan su nombre accesible dentro de la <label>', () => {
    const src = read('components/board/TaskDetailPanel.tsx');
    expect(controls('components/board/TaskDetailPanel.tsx').find((c) => c.attrs.includes('id="detail-title"'))!.attrs).toContain('aria-label="Issue title"');
    expect(controls('components/board/TaskDetailPanel.tsx').find((c) => c.attrs.includes('id="detail-description"'))!.attrs).toContain('aria-labelledby="detail-description-label"');
    expect(src).toContain('htmlFor="detail-description"');
  });

  it('lo que va pegado a su vecino (segmentos de View, acciones de una tarjeta) solo crece en alto', () => {
    const action = constant(read('components/board/CardActionMenu.tsx'), 'ACTION');
    expect(action).toMatch(/(^|\s)max-sm:touch-hit-y(\s|$)/);
    expect(segment(true)).toMatch(/(^|\s)max-sm:touch-hit-y(\s|$)/);
  });

  it('los botones de la barra del tablero llevan la zona entera', () => {
    const bar = readFileSync(resolve(process.cwd(), 'src/components/shared/barButton.ts'), 'utf8');
    const base = /export const BAR_BUTTON =([^;]*);/.exec(bar)?.[1] ?? '';
    expect(base).toMatch(/(^|[\s'])max-sm:touch-hit(\s|')/);
    expect(base).not.toMatch(GROWS);
  });

  it('la zona solo entra en el móvil (max-sm:) o, si cambia la caja del control, con un dedo (pointer-coarse:)', () => {
    for (const file of FILES) {
      const uses = read(file).match(/[\w:[\]()-]*(?:touch-hit(?:-y|-end|-up|-down|-flat)?|touch-pad-[\w[\]]+|min-[hw]-touch)\b/g) ?? [];
      for (const use of uses) expect(use, file).toMatch(use.includes('touch-pad') ? /^pointer-coarse:/ : /^(max-sm|pointer-coarse):/);
    }
  });

  it('la tarjeta mide lo mismo con el dedo que con el ratón: 24 px por valor, con 44 de zona', () => {
    const src = read('components/board/TaskDetailPanel.tsx');
    expect(constant(src, 'DETAIL_FIELD_BASE')).toMatch(/(^|\s)h-6(\s[^]*)?\spointer-coarse:touch-pad-6(\s|$)/);
    expect(constant(src, 'FIELD_VALUE')).toMatch(/(^|\s)min-h-6(\s|$)/);
    // «More details» crece hacia abajo, no sobre la fila de campos de encima; abierto, no pisa la de debajo.
    expect(/<summary className="([^"]*)"/.exec(src)![1]).toContain('pointer-coarse:touch-hit pointer-coarse:touch-hit-down pointer-coarse:group-open:touch-hit-flat');
  });

  it('lo que tiene fondo no cambia de tamaño a la vista: ni borde de relleno ni altura de 44', () => {
    for (const [file, marker] of [
      ['components/board/TaskDetailPanel.tsx', 'data-testid="detail-key"'],
      ['components/board/TaskDetailPanel.tsx', 'data-testid={`activity-tab-${tab}`}'],
      ['components/artifacts/ArtifactsView.tsx', 'data-testid={`artifacts-filter-${id}`}'],
    ]) {
      const control = controls(file).find((c) => c.attrs.includes(marker));
      expect(control, marker).toBeDefined();
      expect(control!.classes, marker).toMatch(/(^|\s)max-sm:touch-hit(\s|$)/);
    }
    // El chip del tipo: sus esquinas siguen redondas con el borde transparente (rounded-touch-pill).
    const type = controls('components/board/TaskDetailPanel.tsx').find((c) => c.attrs.includes('id="detail-type"'));
    expect(type!.classes).toContain('pointer-coarse:rounded-touch-pill');
    // La píldora de «Link one from this space…» la pinta su envoltorio, y el select no lleva fondo.
    const link = controls('components/artifacts/IssueArtifacts.tsx').find((c) => c.attrs.includes('id="issue-source-link"'));
    expect(link!.attrs).toMatch(/wrapperClassName="rounded-full bg-surface-variant hover:bg-border"/);
    expect(link!.classes).not.toMatch(/(^|[\s:])bg-/);
    // Los dos <select> con fondo: el borde transparente se devuelve con margen (touch-pad-*).
    for (const [file, marker, pad] of [
      ['components/board/TaskDetailPanel.tsx', 'id="detail-type"', 'pointer-coarse:touch-pad-[21px]'],
      ['components/artifacts/IssueArtifacts.tsx', 'id="issue-source-link"', 'pointer-coarse:touch-pad-8'],
    ]) {
      const control = controls(file).find((c) => c.attrs.includes(marker));
      expect(control!.classes, marker).toContain(pad);
    }
  });
});

describe('keepFieldFocus', () => {
  it('en la banda de la etiqueta no deja que el campo pierda el foco; en el campo, no hace nada', () => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    label.appendChild(input);
    const onBand = { target: label, currentTarget: label, preventDefault: vi.fn() };
    keepFieldFocus(onBand as never);
    expect(onBand.preventDefault).toHaveBeenCalled();
    const onField = { target: input, currentTarget: label, preventDefault: vi.fn() };
    keepFieldFocus(onField as never);
    expect(onField.preventDefault).not.toHaveBeenCalled();
  });
});

describe('Las utilidades de la zona del pulgar, en index.css', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
  const block = (name: string) => new RegExp(`@utility ${name.replace(/[*-]/g, '\\$&')} \\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1] ?? '';

  it('touch-hit: un ::after absoluto, centrado, de al menos --spacing-touch, debajo del contenido', () => {
    const b = block('touch-hit');
    expect(b).toMatch(/&::after\s*\{/);
    expect(b).toMatch(/position:\s*absolute/);
    expect(b).toMatch(/width:\s*max\(100%,\s*var\(--spacing-touch\)\)/);
    expect(b).toMatch(/height:\s*max\(100%,\s*var\(--touch-hit-h,\s*var\(--spacing-touch\)\)\)/);
    expect(b).toMatch(/translate:\s*-50% var\(--touch-hit-ty,\s*-50%\)/);
    expect(b).toMatch(/z-index:\s*-1/);
    expect(b).toMatch(/isolation:\s*isolate/);
    // Nada que mueva el layout: ni tamaño, ni margen, ni relleno en el propio control.
    const own = b.slice(0, b.indexOf('&::after'));
    expect(own).not.toMatch(/(^|\s)(width|height|min-|margin|padding|border)/);
  });

  it('touch-hit-end: crece hacia el final, nunca sobre el texto de su fila', () => {
    const b = block('touch-hit-end');
    expect(b).toMatch(/inset-inline-start:\s*0/);
    expect(b).toMatch(/width:\s*max\(100%,\s*var\(--spacing-touch\)\)/);
    expect(b).toMatch(/translate:\s*0 var\(--touch-hit-ty,\s*-50%\)/);
    const rm = readFileSync(resolve(process.cwd(), 'src/components/board/DependsOnSection.tsx'), 'utf8');
    expect(rm).toMatch(/max-sm:touch-hit-end[^"]*"\s*\n\s*data-testid="remove-dep-btn"/);
  });

  it('touch-hit-up/-down/-flat solo cambian hacia dónde crece la zona en alto', () => {
    expect(block('touch-hit-up')).toMatch(/--touch-hit-top:\s*100%;\s*--touch-hit-ty:\s*-100%/);
    expect(block('touch-hit-down')).toMatch(/--touch-hit-top:\s*0%;\s*--touch-hit-ty:\s*0%/);
    expect(block('touch-hit-flat')).toMatch(/--touch-hit-h:\s*1\.5rem/);
  });

  it('touch-hit-y: lo mismo, solo en alto', () => {
    const b = block('touch-hit-y');
    expect(b).toMatch(/width:\s*100%/);
    expect(b).toMatch(/height:\s*max\(100%,\s*var\(--spacing-touch\)\)/);
    expect(b).toMatch(/left:\s*0/);
  });

  it('touch-pad-*: el borde transparente que llega a 44 se devuelve con margen negativo', () => {
    const b = block('touch-pad-*');
    expect(b).toMatch(/border-block:\s*calc\(\(var\(--spacing-touch\) - var\(--touch-seen\)\) \/ 2\) solid transparent/);
    expect(b).toMatch(/margin-block:\s*calc\(\(var\(--touch-seen\) - var\(--spacing-touch\)\) \/ 2\)/);
    expect(b).toMatch(/background-clip:\s*padding-box/);
    // El anillo de foco (ring-*) rodea lo que se ve: si no, tapa la etiqueta del campo.
    expect(b).toMatch(/--tw-ring-inset:\s*inset/);
  });
});

/** Safari en el iPhone hace zoom al enfocar un campo de menos de 16 px (16/14 = 14 % en el login) y no lo deshace. */
describe('Los campos bajo un dedo miden 16 px, para que el iPhone no haga zoom', () => {
  const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8');
  const css = read('src/index.css');
  const raised = /@media \(pointer: coarse\) \{\s*input, textarea \{([^}]*)\}/.exec(css)?.[1] ?? '';

  it('dentro de un campo, cada tamaño de letra pequeño vale lo que text-base', () => {
    for (const size of ['xs', 'sm', 'field']) expect(raised).toContain(`--text-${size}: var(--text-base)`);
  });

  it('ningún campo ni constante de campo se salta esos tamaños con un número propio menor de 16', () => {
    const sources = import.meta.glob<string>('../../src/**/*.tsx', { query: '?raw', import: 'default', eager: true });
    const own: string[] = [];
    expect(sources).not.toEqual({});
    for (const [file, src] of Object.entries(sources)) {
      const fields = [
        ...[...src.matchAll(/<(?:input|textarea)\s[\s\S]*?\/>/g)].map((m) => m[0]),
        ...[...src.matchAll(/const \w*(?:input|field)\w*\s*=[^;<]*;/gi)].map((m) => m[0]),
      ];
      for (const field of fields) {
        for (const [, px] of field.matchAll(/(?<![\w:-])text-\[([\d.]+)px\]/g)) if (Number(px) < 16) own.push(`${file}: text-[${px}px]`);
      }
    }
    expect(own).toEqual([]);
  });

  it('la página se sigue pudiendo ampliar con los dedos', () => {
    const viewport = /<meta name="viewport" content="([^"]*)"/.exec(read('index.html'))![1];
    expect(viewport).toMatch(/width=device-width, initial-scale=1/);
    expect(viewport).not.toMatch(/maximum-scale|user-scalable/);
  });
});
