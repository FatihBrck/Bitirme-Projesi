import React, { useEffect, useState } from 'react';
import { FileInput } from '@astryxdesign/core/FileInput';
import { Text } from '@astryxdesign/core/Text';

const formats = ['image/jpeg', 'image/png', 'image/webp'];
const limit = 20 * 1024 * 1024;

export function validPhoto(file) {
  return formats.includes(file.type) && file.size > 0 && file.size <= limit;
}

export function PhotoField({ label, file, busy, change, compact = false }) {
  const [invalid, setInvalid] = useState(false);
  function select(next) {
    const reject = next && !validPhoto(next);
    setInvalid(Boolean(reject));
    if (!reject) change(next);
  }
  return (
    <>
      <FileInput label={label} description="JPEG, PNG veya WebP · en fazla 20 MiB"
        placeholder="Raf fotoğrafı seç veya sürükle" accept={formats.join(',')}
        maxSize={limit} mode={compact ? undefined : 'dropzone'}
        value={file} onChange={select} isDisabled={busy} containerClassName="raf-file-input" />
      {invalid && <Text as="p" role="alert" className="raf-warning-ink">Geçerli bir raf fotoğrafı seç.</Text>}
    </>
  );
}

export function Preview({ file }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!(file instanceof File) || !URL.createObjectURL) return undefined;
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return url && <img src={url} className="raf-preview" alt="Seçilen raf fotoğrafı" />;
}
