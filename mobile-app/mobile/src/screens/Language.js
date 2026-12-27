import React from 'react';
import { View } from 'react-native';
import { T, Btn, s } from '../ui';
import { LANGUAGES } from '../i18n';

// Shown once, on first launch. The language can be changed later in Settings.
export default function Language({ onPick }) {
  return (
    <View style={[s.pad, { flex: 1, justifyContent: 'center' }]}>
      <T size={34} bold style={{ textAlign: 'center' }}>Pocket Wise</T>
      <T muted style={{ textAlign: 'center' }}>בחרי שפה · اختر اللغة · Choose a language</T>
      {LANGUAGES.map(([code, label]) => <Btn key={code} title={label} onPress={() => onPick(code)} />)}
    </View>
  );
}
