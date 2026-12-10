import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The desktop backend's `open_text_file` (src-tauri/src/files.rs) is replaced by a fake.
const opened = vi.hoisted(() => ({ file: null as { name: string; text: string } | null }));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: vi.fn(() => Promise.resolve(opened.file)),
}));

const { KnowledgeSettings } = await import('./KnowledgeSettings');
const { useChatStore } = await import('../chatStore');
const { useSettingsStore } = await import('@/app/settings/settingsStore');
const { translate } = await import('@/app/i18n');

const tr = (key: Parameters<typeof translate>[1]) =>
  translate(useSettingsStore.getState().locale, key);

describe('KnowledgeSettings, native Open dialog', () => {
  beforeEach(() => useChatStore.setState({ documents: [] }));

  async function pick(file: { name: string; text: string }) {
    opened.file = file;
    render(<KnowledgeSettings />);
    await userEvent.click(screen.getByRole('button', { name: tr('chatSettings.addFile') }));
  }

  it('adds a file with a supported extension', async () => {
    await pick({ name: 'notes.md', text: '# Ghi chú' });
    await waitFor(() => {
      expect(useChatStore.getState().documents).toHaveLength(1);
    });
    expect(useChatStore.getState().documents[0]?.name).toBe('notes.md');
  });

  it('refuses a file with another extension', async () => {
    await pick({ name: 'bai.pdf', text: 'x' });
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('chatSettings.supportedFiles'));
    expect(useChatStore.getState().documents).toEqual([]);
  });

  it('adds a file whose name Android could not tell (Rust answers with the label, #402)', async () => {
    await pick({ name: tr('chatSettings.fileFilter'), text: 'Ghi chú' });
    await waitFor(() => {
      expect(useChatStore.getState().documents).toHaveLength(1);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps two files whose names Android could not tell (a same name replaces a document)', async () => {
    const label = tr('chatSettings.fileFilter');
    await pick({ name: label, text: 'Ghi chú một' });
    await waitFor(() => {
      expect(useChatStore.getState().documents).toHaveLength(1);
    });
    opened.file = { name: label, text: 'Ghi chú hai' };
    await userEvent.click(screen.getByRole('button', { name: tr('chatSettings.addFile') }));
    await waitFor(() => {
      expect(useChatStore.getState().documents).toHaveLength(2);
    });
    const docs = useChatStore.getState().documents;
    expect(docs.map((d) => d.text)).toEqual(['Ghi chú một', 'Ghi chú hai']);
    expect(docs.map((d) => d.name)).toEqual([label, `${label} (2)`]);
  });
});
