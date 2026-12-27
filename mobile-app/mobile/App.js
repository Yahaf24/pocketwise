import React, { useCallback, useEffect, useState } from 'react';
import { I18nManager, Pressable, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { api, loadToken, clearToken, setUnauthorizedHandler } from './src/api';
import { ThemeContext, light, dark, T } from './src/ui';
import { LangContext, makeLang } from './src/lang';
import { getLang, setLang } from './src/prefs';
import Language from './src/screens/Language';
import Auth from './src/screens/Auth';
import Home from './src/screens/Home';
import Add from './src/screens/Add';
import Afford from './src/screens/Afford';
import Alerts from './src/screens/Alerts';
import Challenges from './src/screens/Challenges';
import Budget from './src/screens/Budget';
import Recurring from './src/screens/Recurring';
import Goals from './src/screens/Goals';
import Insights from './src/screens/Insights';
import Settings from './src/screens/Settings';

// Direction follows the chosen language (see src/lang.js), so the OS must not mirror on its own.
I18nManager.allowRTL(false);
I18nManager.forceRTL(false);
I18nManager.swapLeftAndRightInRTL(false);

const TABS = [['home', 'בית', '⌂'], ['budget', 'תקציב', '▤'], ['add', '', '+'], ['goals', 'יעדים', '★'], ['insights', 'תובנות', '▥']];

export default function App() {
  const system = useColorScheme();
  const [pref, setPref] = useState('system');
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [cats, setCats] = useState([]);
  const [tab, setTab] = useState('home');
  const [sub, setSub] = useState(null);
  const [addType, setAddType] = useState('expense');
  const [version, setVersion] = useState(0);
  const [lang, setLangState] = useState(null);
  const theme = (pref === 'system' ? system : pref) === 'dark' ? dark : light;

  const boot = useCallback(async () => {
    try {
      const [c, st] = await Promise.all([api('GET', '/api/categories'), api('GET', '/api/settings')]);
      setCats(c); setPref(st.theme); setAuthed(true);
    } catch { setAuthed(false); }
  }, []);
  useEffect(() => {
    setUnauthorizedHandler(() => { clearToken(); setAuthed(false); });
    getLang().then(setLangState)
      .then(loadToken).then((tk) => (tk ? boot() : null)).finally(() => setReady(true));
  }, [boot]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  const chooseLang = (code) => { setLangState(code); setLang(code); };
  const L = makeLang(lang || 'he', I18nManager.isRTL);
  const { tr, rowDir } = L;
  let body;
  if (!lang) body = <Language onPick={chooseLang} />;
  else if (!authed) body = <Auth onDone={boot} />;
  else if (sub === 'add') body = <Add initialType={addType} cats={cats} onClose={() => setSub(null)} onSaved={() => { setSub(null); setVersion((v) => v + 1); }} />;
  else if (sub === 'settings') body = <Settings onLang={chooseLang} onBack={() => setSub(null)} onTheme={setPref} onLogout={() => { setSub(null); setAuthed(false); setTab('home'); }} />;
  else if (sub === 'alerts') body = <Alerts cats={cats} onBack={() => setSub(null)} onSettings={() => setSub('settings')} />;
  else if (sub === 'challenges') body = <Challenges onBack={() => setSub(null)} />;
  else if (sub === 'afford') body = <Afford onBack={() => setSub(null)} />;
  else if (sub === 'recurring') body = <Recurring cats={cats} onBack={() => setSub(null)} />;
  else if (tab === 'home') body = <Home cats={cats} version={version} onSettings={() => setSub('settings')} onAfford={() => setSub('afford')} onAlerts={() => setSub('alerts')} onAdd={(type) => { setAddType(type); setSub('add'); }} />;
  else if (tab === 'budget') body = <Budget cats={cats} version={version} onRecurring={() => setSub('recurring')} />;
  else if (tab === 'goals') body = <Goals onChallenges={() => setSub('challenges')} />;
  else body = <Insights cats={cats} version={version} />;

  return (
    <LangContext.Provider value={L}>
    <ThemeContext.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <StatusBar style={theme === dark ? 'light' : 'dark'} />
        <View style={{ flex: 1 }}>{body}</View>
        {lang && authed && !sub && (
          <View style={{ flexDirection: rowDir, backgroundColor: theme.card, paddingBottom: 18, paddingTop: 8, justifyContent: 'space-around', alignItems: 'center', borderTopWidth: 1, borderTopColor: theme.line }}>
            {TABS.map(([k, label, icon]) => k === 'add' ? (
              <Pressable key={k} accessibilityRole="button" accessibilityLabel={tr('הוספת תנועה')} onPress={() => { setAddType('expense'); setSub('add'); }}
                style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center', marginTop: -28, borderWidth: 4, borderColor: theme.bg }}>
                <T size={28} color={theme.onPrimary} style={{ textAlign: 'center' }}>+</T>
              </Pressable>
            ) : (
              <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)} style={{ minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <T size={18} color={tab === k ? theme.primary : theme.muted} style={{ textAlign: 'center' }}>{icon}</T>
                <T size={12} bold={tab === k} color={tab === k ? theme.primary : theme.muted} style={{ textAlign: 'center' }}>{tr(label)}</T>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </ThemeContext.Provider>
    </LangContext.Provider>
  );
}
