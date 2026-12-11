import { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Code2, Italic, List, Strikethrough } from 'lucide-react';
export default function RichEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [epoch, setEpoch] = useState(0);
  const editor = useEditor({
    extensions: [StarterKit],
    content: value,
    editorProps: { attributes: { 'aria-label': 'Teks kaya', role: 'textbox' } },
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
      setEpoch((v) => v + 1);
    },
    onSelectionUpdate: () => setEpoch((v) => v + 1),
  });
  useEffect(() => {
    if (editor && value !== editor.getHTML()) editor.commands.setContent(value, { emitUpdate: false });
  }, [value, editor]);
  if (!editor) return null;
  return (
    <div className="rich-editor" data-change={epoch}>
      <div className="editor-toolbar">
        {[
          {
            label: 'Tebal',
            Icon: Bold,
            active: 'bold',
            action: () => editor.chain().focus().toggleBold().run(),
          },
          {
            label: 'Miring',
            Icon: Italic,
            active: 'italic',
            action: () => editor.chain().focus().toggleItalic().run(),
          },
          {
            label: 'Coret',
            Icon: Strikethrough,
            active: 'strike',
            action: () => editor.chain().focus().toggleStrike().run(),
          },
          {
            label: 'Daftar',
            Icon: List,
            active: 'bulletList',
            action: () => editor.chain().focus().toggleBulletList().run(),
          },
          {
            label: 'Kode',
            Icon: Code2,
            active: 'code',
            action: () => editor.chain().focus().toggleCode().run(),
          },
        ].map(({ label, Icon, active, action }) => (
          <button
            className="icon-btn"
            type="button"
            key={label}
            aria-label={label}
            aria-pressed={editor.isActive(active)}
            onClick={action}
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
