import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { T, Card, Btn, Field, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, shekel, toCents } from '../api';

export default function Recurring({ cats, onBack }) {
  const t = useTheme();
  const { tr, rowDir } = useLang();
  const [list, setList] = useState([]);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('1');
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setList(await api('GET', '/api/recurring')); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  async function add() {
    const cents = toCents(amount); const d = parseInt(day, 10);
    if (!name.trim() || !cents || !(d >= 1 && d <= 28)) return setErr('נא למלא שם, סכום ויום בחודש (1 עד 28)');
    try {
      await api('POST', '/api/recurring', { name: name.trim(), amount_cents: cents, day_of_month: d, category_id: (cats.find((c) => c.name === 'דיור') || cats[0] || {}).id ?? null });
      setName(''); setAmount(''); setErr(''); load();
    } catch (e) { setErr(e.message); }
  }
  function remove(id) {
    Alert.alert(tr('למחוק הוצאה קבועה?'), tr('תנועות שכבר נרשמו יישארו.'), [
      { text: tr('ביטול'), style: 'cancel' },
      { text: tr('מחיקה'), style: 'destructive', onPress: async () => { try { await api('DELETE', '/api/recurring/' + id); load(); } catch (e) { setErr(e.message); } } },
    ]);
  }
  const total = list.filter((r) => r.active).reduce((a, r) => a + r.amount_cents, 0);
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, justifyContent: 'center' }}><T bold color={t.primary}>{tr('חזרה')}</T></Pressable>
      <T size={28} bold>{tr('הוצאות קבועות')}</T>
      <T muted>{tr('נרשמות לבד כל חודש ביום שבחרת')}</T>
      <ErrorText>{err}</ErrorText>
      {list.map((r) => (
        <Card key={r.id} style={{ flexDirection: rowDir, alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}><T bold>{r.name}</T><T size={13} muted>{tr('כל {d} בחודש', { d: r.day_of_month })}</T></View>
          <T bold color={t.danger}>{shekel(r.amount_cents)}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('מחיקה') + ' ' + r.name} onPress={() => remove(r.id)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><T>🗑</T></Pressable>
        </Card>
      ))}
      <Card style={{ backgroundColor: t.tint, flexDirection: rowDir, justifyContent: 'space-between' }}><T bold>{tr('סה״כ קבוע בחודש')}</T><T bold>{shekel(total)}</T></Card>
      <T size={18} bold>{tr('הוספת הוצאה קבועה')}</T>
      <Field label={tr('שם')} value={name} onChangeText={setName} maxLength={60} />
      <Field label={tr('סכום (₪)')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Field label={tr('יום בחודש (1 עד 28)')} value={day} onChangeText={setDay} keyboardType="number-pad" maxLength={2} />
      <Btn title={tr('הוספה')} onPress={add} />
    </ScrollView>
  );
}
