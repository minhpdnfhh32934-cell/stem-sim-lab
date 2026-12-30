import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The desktop backend's `open_text_file` (src-tauri/src/files.rs) is replaced by a fake.
const opened = vi.hoisted(() => ({
  file: null as { name: string; text: string } | null,
  error: null as string | null,
}));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  // Rust answers an error as a plain string.
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
  invoke: vi.fn(() => (opened.error ? Promise.reject(opened.error) : Promise.resolve(opened.file))),
}));

const { KnowledgeSettings } = await import('./KnowledgeSettings');
const { useChatStore } = await import('../chatStore');
const { useSettingsStore } = await import('@/app/settings/settingsStore');
const { translate } = await import('@/app/i18n');

const tr = (key: Parameters<typeof translate>[1]) =>
  translate(useSettingsStore.getState().locale, key);

describe('KnowledgeSettings, native Open dialog', () => {
  beforeEach(() => {
    opened.error = null;
    useChatStore.setState({ documents: [] });
  });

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

  it('says so when there is no room to keep the file (it works until SimLab closes)', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await pick({ name: 'notes.md', text: '# Ghi chú' });
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('chatSettings.fileNotKept'));
    expect(useChatStore.getState().documents).toHaveLength(1);
    write.mockRestore();
  });

  it('refuses a file with another extension', async () => {
    await pick({ name: 'bai.pdf', text: 'x' });
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('chatSettings.supportedFiles'));
    expect(useChatStore.getState().documents).toEqual([]);
  });

  it('says how to save a file it cannot read as text, not the raw error', async () => {
    opened.error = 'not utf-8';
    await pick({ name: 'notes.txt', text: '' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bạn mở tệp, lưu lại với mã UTF-8 rồi thêm lần nữa nhé.');
    expect(alert).not.toHaveTextContent('not utf-8');
    expect(useChatStore.getState().documents).toEqual([]);
  });

  it('refuses a 21st file and says why; a file with a name already there replaces it', async () => {
    const documents = Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      name: `note-${String(i)}.txt`,
      text: 'cũ',
      addedAt: 0,
    }));
    useChatStore.setState({ documents });
    await pick({ name: 'note-20.txt', text: 'mới' });
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('chatSettings.tooManyFiles'));
    expect(useChatStore.getState().documents).toEqual(documents);

    opened.file = { name: 'note-0.txt', text: 'mới' };
    await userEvent.click(screen.getByRole('button', { name: tr('chatSettings.addFile') }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    const docs = useChatStore.getState().documents;
    expect(docs).toHaveLength(20);
    expect(docs.find((d) => d.name === 'note-0.txt')?.text).toBe('mới');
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
