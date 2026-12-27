import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, View } from 'react-native';
import { T, Card, Btn, Field, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { LANGUAGES } from '../i18n';
import { api, clearToken, toCents } from '../api';
import { getCelebrate, setCelebrate } from '../prefs';

export default function Settings({ onBack, onTheme, onLogout, onLang }) {
  const t = useTheme();
  const { tr, rowDir, lang } = useLang();
  const [st, setSt] = useState(null);
  const [budget, setBudget] = useState('');
  const [savings, setSavings] = useState('');
  const [err, setErr] = useState('');
  const [party, setParty] = useState(true);
  useEffect(() => { getCelebrate().then(setParty); }, []);
  useEffect(() => { api('GET', '/api/settings').then((x) => { setSt(x); setBudget(x.monthly_budget_cents != null ? String(x.monthly_budget_cents / 100) : ''); setSavings(x.monthly_savings_cents != null ? String(x.monthly_savings_cents / 100) : ''); }).catch((e) => setErr(e.message)); }, []);
  async function save(next) {
    setSt(next);
    try { await api('PUT', '/api/settings', next); onTheme(next.theme); setErr(''); } catch (e) { setErr(e.message); }
  }
  async function saveBudget() {
    const cents = budget.trim() === '' ? null : toCents(budget);
    if (budget.trim() !== '' && cents === null) return setErr('נא להזין סכום תקין');
    save({ ...st, monthly_budget_cents: cents });
  }
  async function saveSavings() {
    const cents = savings.trim() === '' ? null : toCents(savings);
    if (savings.trim() !== '' && cents === null) return setErr('נא להזין סכום תקין');
    save({ ...st, monthly_savings_cents: cents });
  }
  function del() {
    Alert.alert(tr('למחוק את החשבון?'), tr('כל הנתונים שלך יימחקו ולא ניתן לשחזר אותם.'), [
      { text: tr('ביטול'), style: 'cancel' },
      { text: tr('מחיקת החשבון'), style: 'destructive', onPress: async () => { try { await api('DELETE', '/api/auth/me'); await clearToken(); onLogout(); } catch (e) { setErr(e.message); } } },
    ]);
  }
  if (!st) return <View style={[s.pad, { paddingTop: 48 }]}><ErrorText>{err}</ErrorText><T muted>{tr('טוענת…')}</T></View>;
  const sw = (k, label, sub) => (
    <Card style={{ flexDirection: rowDir, alignItems: 'center', gap: 12, minHeight: 64 }}>
      <View style={{ flex: 1 }}><T bold>{tr(label)}</T><T size={13} muted>{tr(sub)}</T></View>
      <Switch accessibilityLabel={tr(label)} value={st[k]} onValueChange={(v) => save({ ...st, [k]: v })} trackColor={{ true: t.primary }} />
    </Card>
  );
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, justifyContent: 'center' }}><T bold color={t.primary}>{tr('חזרה')}</T></Pressable>
      <T size={28} bold>{tr('הגדרות')}</T>
      <ErrorText>{err}</ErrorText>
      <T size={16} bold>{tr('תצוגה')}</T>
      <View style={{ flexDirection: rowDir, gap: 8 }}>
        {[['light', 'בהיר'], ['dark', 'כהה'], ['system', 'לפי המכשיר']].map(([k, l]) => (
          <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: st.theme === k }} onPress={() => save({ ...st, theme: k })}
            style={{ flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: st.theme === k ? t.primary : t.card }}>
            <T bold color={st.theme === k ? t.onPrimary : t.ink} style={{ textAlign: 'center' }}>{tr(l)}</T>
          </Pressable>
        ))}
      </View>
      <T size={16} bold>{tr('שפה')}</T>
      <View style={{ flexDirection: rowDir, gap: 8 }}>
        {LANGUAGES.map(([code, label]) => (
          <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected: lang === code }} onPress={() => onLang(code)}
            style={{ flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: lang === code ? t.primary : t.card }}>
            <T bold color={lang === code ? t.onPrimary : t.ink} style={{ textAlign: 'center' }}>{label}</T>
          </Pressable>
        ))}
      </View>
      <T size={16} bold>{tr('תקציב כולל')}</T>
      <Field label={tr('תקציב חודשי כולל (₪)')} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" onEndEditing={saveBudget} />
      <Field label={tr('יעד חיסכון חודשי (₪)')} value={savings} onChangeText={setSavings} keyboardType="decimal-pad" onEndEditing={saveSavings} />
      <Card style={{ flexDirection: rowDir, alignItems: 'center', gap: 12, minHeight: 64 }}>
        <View style={{ flex: 1 }}><T bold>{tr('אנימציית חגיגה')}</T><T size={13} muted>{tr('אורות, קונפטי וגשם כסף כשמגיעים ליעד. ההודעה באור ירוק תמיד מוצגת.')}</T></View>
        <Switch accessibilityLabel={tr('אנימציית חגיגה')} value={party} onValueChange={(v) => { setParty(v); setCelebrate(v); }} trackColor={{ true: t.primary }} />
      </Card>
      <T size={16} bold>{tr('התראות')}</T>
      {sw('notify_budget', 'חריגה מתקציב', 'כשקטגוריה עוברת את המגבלה')}
      {sw('notify_inactive', 'תזכורת לעדכן', 'אחרי שלושה ימים בלי רישום')}
      {sw('notify_savings', 'שיפור בחיסכון', 'כשחסכת השבוע יותר מהשבוע שעבר')}
      {sw('notify_spending', 'עלייה בהוצאות', 'כשקטגוריה עולה ב-30% או יותר')}
      {sw('notify_daily', 'תזכורת יומית', 'לרשום את ההוצאות של היום')}
      {sw('notify_recurring', 'הוצאה קבועה קרובה', 'יום לפני החיוב')}
      <T size={13} muted>{tr('ההתראות מופיעות במרכז ההתראות. שליחה לטלפון כשהאפליקציה סגורה, כולל התזכורת היומית, תתווסף בהמשך.')}</T>
      <Btn kind="soft" title={tr('התנתקות')} onPress={async () => { await clearToken(); onLogout(); }} />
      <Pressable accessibilityRole="button" onPress={del} style={{ minHeight: 48, justifyContent: 'center' }}><T bold color={t.danger} style={{ textAlign: 'center' }}>{tr('מחיקת החשבון')}</T></Pressable>
    </ScrollView>
  );
}
