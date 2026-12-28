import React, { useEffect, useRef } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';

export const scanUrl = id => id ? '#/scan?scan=' + encodeURIComponent(id) : '#/scan';
export const mediaUrl = id => '/api/media/' + encodeURIComponent(id);
export const formatDate = value => new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value));
export const positionCode = number => String(number).padStart(2, '0');

export function locationLabel(library, shelfId, position) {
  const shelf = library.shelves.find(item => item.id === shelfId);
  const bookcase = library.bookcases.find(item => item.id === shelf?.bookcaseId);
  return [bookcase?.name, shelf?.name || 'Raf', position == null ? '' : position + '. kitap']
    .filter(Boolean).join(' / ');
}

export function errorText(error) {
  if (error?.status === 429) return 'Çok fazla istek gönderildi. Birkaç dakika sonra yeniden dene.';
  if (error instanceof TypeError) return 'Sunucuya bağlanılamadı. Bağlantını kontrol edip yeniden dene.';
  return error?.message || 'İşlem tamamlanamadı. Yeniden dene.';
}

export function ErrorNotice({ error, title, focus = false }) {
  const ref = useRef(null);
  useEffect(() => {
    if (error && focus) ref.current?.focus();
  }, [error, focus]);
  if (!error) return null;
  return (
    <VStack className="raf-notice" role="alert" tabIndex={-1} ref={ref}>
      <Banner status="error" title={title || errorText(error)} description={title && errorText(error)} />
    </VStack>
  );
}

export function LoadState({ error, label, retry }) {
  return error ? (
    <VStack gap={3} hAlign="start">
      <ErrorNotice error={error} />
      <Button label="Yeniden dene" onClick={retry} />
    </VStack>
  ) : <Text as="p" color="secondary" role="status">{label}</Text>;
}

export function PageHeading({ title, description, children }) {
  return (
    <HStack className="raf-page-heading" as="header" gap={4} hAlign="between" vAlign="center" wrap="wrap">
      <VStack gap={1}>
        <Heading level={1} className="raf-page-title">{title}</Heading>
        {description && <Text as="p" color="secondary">{description}</Text>}
      </VStack>
      {children}
    </HStack>
  );
}
