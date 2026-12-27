import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { T, Card, Bar, Btn, Field, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, shekel, toCents, thisMonth } from '../api';

export default function Budget({ cats, onRecurring, version }) {
  const t = useTheme();
  const { tr, rowDir } = useLang();
  const [limits, setLimits] = useState({});
  const [spent, setSpent] = useState({});
  const [edit, setEdit] = useState(null);
  const [val, setVal] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const [b, ins] = await Promise.all([api('GET', '/api/budgets'), api('GET', '/api/insights?month=' + thisMonth())]);
      setLimits(Object.fromEntries(b.map((x) => [x.category_id, x.limit_cents])));
      setSpent(Object.fromEntries(ins.by_category.map((x) => [x.category_id, x.total_cents])));
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load, version]);
  async function save(id) {
    const cents = val.trim() === '0' ? 0 : toCents(val);
    if (cents === null) return setErr('נא להזין סכום תקין');
    try { await api('PUT', '/api/budgets/' + id, { limit_cents: cents }); setEdit(null); setVal(''); setErr(''); load(); } catch (e) { setErr(e.message); }
  }
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]} keyboardShouldPersistTaps="handled">
      <T size={28} bold>{tr('תקציב חודשי')}</T>
      <ErrorText>{err}</ErrorText>
      {cats.map((c) => {
        const lim = limits[c.id]; const sp = spent[c.id] || 0; const over = lim != null && sp > lim;
        return (
          <Card key={c.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: rowDir, justifyContent: 'space-between' }}>
              <T bold>{tr(c.name)}</T>
              <T>{shekel(sp)}{lim != null ? ' / ' + shekel(lim) : ''}</T>
            </View>
            {lim != null && <Bar pct={lim ? (sp / lim) * 100 : 100} over={over} />}
            {lim != null && <T size={13} color={over ? t.danger : t.muted}>{over ? tr('חריגה של {sum}', { sum: shekel(sp - lim) }) : tr('נשארו {sum}', { sum: shekel(lim - sp) })}</T>}
            {edit === c.id ? (
              <View style={{ gap: 8 }}>
                <Field label={tr('תקציב חודשי (₪)')} value={val} onChangeText={setVal} keyboardType="decimal-pad" />
                <Btn title={tr('שמירה')} onPress={() => save(c.id)} />
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => { setEdit(c.id); setVal(lim != null ? String(lim / 100) : ''); }} style={{ minHeight: 44, justifyContent: 'center' }}>
                <T bold color={t.primary}>{tr(lim != null ? 'שינוי תקציב' : 'קביעת תקציב')}</T>
              </Pressable>
            )}
          </Card>
        );
      })}
      <Btn kind="soft" title={tr('הוצאות קבועות')} onPress={onRecurring} />
    </ScrollView>
  );
}
