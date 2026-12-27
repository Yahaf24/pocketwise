import React, { useState } from 'react';
import { View } from 'react-native';
import { T, Btn, Field, ErrorText, s } from '../ui';
import { api, saveToken } from '../api';
import { useLang } from '../lang';

export default function Auth({ onDone }) {
  const { tr } = useLang();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    setErr(''); setBusy(true);
    try {
      const r = await api('POST', mode === 'login' ? '/api/auth/login' : '/api/auth/register', { email, password });
      await saveToken(r.token);
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <View style={[s.pad, { flex: 1, justifyContent: 'center' }]}>
      <T size={34} bold>Pocket Wise</T>
      <T muted>{tr(mode === 'login' ? 'טוב לראות אותך שוב' : 'פותחות חשבון וחוסכות חכם')}</T>
      <Field label={tr('מייל')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label={tr('סיסמה (8 תווים לפחות)')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
      <ErrorText>{err}</ErrorText>
      <Btn title={tr(mode === 'login' ? 'התחברות' : 'הרשמה')} onPress={submit} disabled={busy || !email || !password} />
      <Btn kind="soft" title={tr(mode === 'login' ? 'אין לי חשבון, להרשמה' : 'כבר יש לי חשבון')} onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }} />
    </View>
  );
}
