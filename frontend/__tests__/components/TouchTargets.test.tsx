/**
 * Las dos decisiones de Oscar del 22/12/2026 sobre el tablero vacío y el móvil:
 * sin la etiqueta que iba encima del título, y filas de filtro y pestañas de columna de 44 px
 * con las listas mostrando cinco filas enteras.
 *
 * Las alturas se midieron en el navegador (workspace/emil/decisiones: 28→44 px en las filas,
 * 38→44 en las pestañas, 924→1300 px de contenido y 20 filas a la vista). Lo que estos tests
 * fijan es que esas alturas salen de los tokens, que es lo único que el navegador no puede
 * cambiar por su cuenta: si alguien vuelve a poner un número suelto, el test lo nota.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { render, screen } from '@testing-library/react';
import { BoardEmptyState } from '../../src/components/board/BoardEmptyState';
import { ColumnTabBar } from '../../src/components/board/ColumnTabBar';
import { FilterPanel } from '../../src/components/layout/FilterPanel';
import { useAppStore } from '../../src/stores/useAppStore';
import type { Status } from '../../src/types';

vi.mock('../../src/api/client', () => ({
  getLabels: vi.fn().mockResolvedValue(['beta']),
  getWorkerHarnesses: vi.fn().mockResolvedValue([{ id: 'claude-code', label: 'Claude Code' }]),
  getUsers: vi.fn().mockResolvedValue([]),
}));

const STATUSES: Status[] = [
  { id: 'todo', name: 'To do', category: 'todo' },
  { id: 'in-progress', name: 'In progress', category: 'in-progress' },
  { id: 'done', name: 'Done', category: 'done' },
];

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
  it('cada pestaña usa h-tab, sin un número suelto', () => {
    render(
      <ColumnTabBar statuses={STATUSES} activeColumn="todo" taskCounts={{ todo: 2, 'in-progress': 1, done: 0 } as never} onSelect={() => {}} />,
    );
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    for (const tab of tabs) {
      expect(tab.className).toContain('h-tab');
      expect(tab.className).not.toMatch(/h-\[\d+px\]/);
    }
  });
});

describe('FilterPanel — filas y listas desde los tokens', () => {
  function openPanel() {
    useAppStore.setState({
      activeSpaceId: 'space-1',
      spaces: [{ id: 'space-1', name: 'Space', statuses: STATUSES, createdAt: '', updatedAt: '' }],
      filters: {},
      epics: [],
    });
    render(<FilterPanel onClose={() => {}} anchorRef={{ current: null }} />);
    return screen.getByTestId('filter-panel');
  }

  it('cada fila de opción mide lo que dice --spacing-row', () => {
    const panel = openPanel();
    // Las filas de opción son las de cada fieldset; la del campo de texto no es una fila.
    const rows = Array.from(panel.querySelectorAll('fieldset label'));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.className).toContain('min-h-row');
    expect(panel.querySelectorAll('.min-h-7').length).toBe(0);
  });

  it('cada lista se corta en --spacing-filter-list', () => {
    const panel = openPanel();
    const lists = Array.from(panel.querySelectorAll('fieldset > div.overflow-y-auto'));
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) expect(list.className).toContain('max-h-filter-list');
    expect(panel.querySelectorAll('.max-h-36').length).toBe(0);
  });
});

describe('Los tokens del móvil', () => {
  // jsdom pone import.meta.url en http, así que la hoja se lee desde la raíz del proyecto.
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
  const phone = css.slice(css.indexOf('@media (width < 40rem)'));

  it('existen en @theme con la medida de escritorio', () => {
    expect(css).toMatch(/--spacing-row:\s+1\.75rem/);        // 28px
    expect(css).toMatch(/--spacing-tab:\s+2\.375rem/);       // 38px
    expect(css).toMatch(/--spacing-filter-list:\s+9rem/);    // 144px = cinco de 28
  });

  it('el móvil los sube a 44 px y a 220 px (cinco filas de 44, sin cortar)', () => {
    expect(phone).toMatch(/--spacing-row:\s+2\.75rem/);
    expect(phone).toMatch(/--spacing-tab:\s+2\.75rem/);
    expect(phone).toMatch(/--spacing-filter-list:\s+13\.75rem/);
  });
});
