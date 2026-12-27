import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { T, Btn, Field, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, toCents, today } from '../api';

export default function Add({ cats, onClose, onSaved, initialType = 'expense' }) {
  const t = useTheme();
  const { tr, rowDir } = useLang();
  const [type, setType] = useState(initialType);
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState(cats[0] ? cats[0].id : null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    const cents = toCents(amount);
    if (!cents) return setErr('נא להזין סכום חיובי');
    setBusy(true); setErr('');
    try {
      await api('POST', '/api/transactions', { type, amount_cents: cents, category_id: type === 'expense' ? cat : null, occurred_on: today(), note: note || null });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: rowDir, justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('סגירה')} onPress={onClose} style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }}><T size={22}>✕</T></Pressable>
        <T size={22} bold>{tr('תנועה חדשה')}</T>
        <View style={{ width: 44 }} />
      </View>
      <View style={{ flexDirection: rowDir, backgroundColor: t.card, borderRadius: 14, padding: 4 }}>
        {[['expense', 'הוצאה'], ['income', 'הכנסה']].map(([k, l]) => (
          <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: type === k }} onPress={() => setType(k)}
            style={{ flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: type === k ? t.primary : 'transparent' }}>
            <T bold color={type === k ? t.onPrimary : t.muted}>{tr(l)}</T>
          </Pressable>
        ))}
      </View>
      <Field label={tr('סכום (₪)')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
      {type === 'expense' && (
        <View style={{ gap: 8 }}>
          <T bold>{tr('קטגוריה')}</T>
          <View style={{ flexDirection: rowDir, flexWrap: 'wrap', gap: 8 }}>
            {cats.map((c) => (
              <Pressable key={c.id} accessibilityRole="button" accessibilityState={{ selected: cat === c.id }} onPress={() => setCat(c.id)}
                style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 14, justifyContent: 'center', backgroundColor: cat === c.id ? t.tint : t.card, borderWidth: 2, borderColor: cat === c.id ? t.primary : 'transparent' }}>
                <T bold={cat === c.id}>{tr(c.name)}</T>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <Field label={tr('הערה (אפשר לדלג)')} value={note} onChangeText={setNote} maxLength={200} />
      <ErrorText>{err}</ErrorText>
      <Btn kind="mint" title={tr('שמירה')} onPress={save} disabled={busy} />
    </ScrollView>
  );
}
