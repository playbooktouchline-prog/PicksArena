import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

/** "Add photo" button for support messages, with a preview of the chosen photo. */
export function PhotoPicker({ photo, onChange, disabled }: { photo: File | null; onChange: (f: File | null) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreview(null);
    };
  }, [photo]);

  return (
    <div className="sup-pick">
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          if (e.target.files?.[0]) onChange(e.target.files[0]);
          e.target.value = ''; // so the same photo can be picked again after removing it
        }}
      />
      {preview && <img src={preview} alt="Photo to send" />}
      <button type="button" className="ghost-sm" disabled={disabled} onClick={() => input.current?.click()}>
        <Icon name="image" size={16} /> {photo ? 'Change photo' : 'Add photo'}
      </button>
      {photo && (
        <button type="button" className="icon-btn" aria-label="Remove photo" disabled={disabled} onClick={() => onChange(null)}>
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}
