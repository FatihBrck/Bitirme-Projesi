import React, { useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { HairlineFigure } from './HairlineFigure';
import { validateAuth } from './contracts';
import { ErrorNotice } from './shared';

const empty = { name: '', email: '', password: '' };

export function AuthPrototype({ signIn, user, sessionError, expired, retrySession }) {
  const [mode, setMode] = useState('login');
  const [fields, setFields] = useState(empty);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const form = useRef(null);
  const registering = mode === 'register';

  function change(field, value) {
    setFields(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: undefined }));
    setError(null);
  }

  function switchMode() {
    setMode(registering ? 'login' : 'register');
    setFields(current => ({ ...current, password: '' }));
    setErrors({});
    setError(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const nextErrors = validateAuth(mode, fields);
    setErrors(nextErrors);
    const invalid = Object.keys(nextErrors)[0];
    if (invalid) {
      form.current?.elements.namedItem(invalid)?.focus();
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await signIn(mode, {
        email: fields.email.trim(),
        password: fields.password,
        ...(registering && { name: fields.name.trim() }),
      });
    } catch (failure) {
      setError(failure);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function field(name, label, props = {}) {
    return <TextInput
      label={label} htmlName={name} value={fields[name]} onChange={value => change(name, value)}
      required isRequired isDisabled={busy} containerClassName="raf-field"
      status={errors[name] ? { type: 'error', message: errors[name] } : undefined} {...props}
    />;
  }

  return (
    <main className="raf-auth">
      <VStack as="section" className="raf-auth-editorial" gap={4}>
        <HStack as="header" className="raf-auth-brand" vAlign="center" gap={3}>
          <Text as="p" className="raf-wordmark">raf.</Text>
          <Text as="p" type="supporting" color="secondary">Kişisel kitap arşivi</Text>
        </HStack>
        <VStack className="raf-auth-statement" gap={3} hAlign="start">
          <Text className="raf-index" aria-hidden="true">01</Text>
          <Heading level={1} className="raf-auth-title">Her kitabın<br />bir yeri var.</Heading>
          <Text as="p" className="raf-auth-feature">Fotoğrafla kaydet. Yerini bil. Yeniden bul.</Text>
          <HairlineFigure />
        </VStack>
      </VStack>
      <VStack as="section" className="raf-auth-panel">
        <VStack as="form" gap={4} className="raf-auth-form" ref={form} onSubmit={submit} aria-labelledby="raf-auth-form-title">
          <VStack gap={1}>
            <Heading level={2} id="raf-auth-form-title">{registering ? 'Kendi arşivini oluştur' : 'Kitaplığına hoş geldin'}</Heading>
            <Text as="p" color="secondary">{registering ? 'Kitapların için bir hesap aç.' : 'Kitaplarını görmek için giriş yap.'}</Text>
          </VStack>
          {user && <Text as="p" type="supporting" color="secondary">Açık oturum · {user.name}</Text>}
          <ErrorNotice error={error || sessionError} focus />
          {expired && <Text as="p" type="supporting">
            Kaydedilmemiş incelemeye aynı hesapla 15 dakika içinde dönebilirsin. Fotoğrafları yeniden seçmen gerekir.
          </Text>}
          {retrySession && <Button label="Oturumu yeniden denetle" onClick={retrySession} isDisabled={busy} />}
          <VStack gap={3}>
            {registering && field('name', 'Adın', { autoComplete: 'name', maxLength: 80 })}
            {field('email', 'E-posta', { type: 'email', autoComplete: 'email', maxLength: 254, autoCapitalize: 'none' })}
            {field('password', 'Parola', {
              type: 'password', autoComplete: registering ? 'new-password' : 'current-password',
              minLength: registering ? 10 : undefined,
              description: registering ? 'En az 10 karakter kullan.' : undefined,
            })}
          </VStack>
          <Button
            type="submit" width="100%" variant="primary" isLoading={busy}
            label={registering ? 'Hesap oluştur' : 'Giriş yap'}
          />
          <HStack gap={1} vAlign="center" wrap="wrap" className="raf-auth-switch">
            <Text>{registering ? 'Zaten hesabın var mı?' : 'Raf’ta yeni misin?'}</Text>
            <Button variant="ghost" label={registering ? 'Girişe dön' : 'Hesap oluştur'} onClick={switchMode} isDisabled={busy} />
          </HStack>
          {user && <Button href="#/library" variant="secondary" label="Açık oturuma dön" />}
        </VStack>
      </VStack>
    </main>
  );
}
