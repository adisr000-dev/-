// Text / TextInput שמתרגמים את הטקסט לשפה שנבחרה (ראו lib/i18n.ts).
// כל הקבצים מייבאים את Text ו-TextInput מכאן במקום מ-react-native.
import { Children, cloneElement, isValidElement, type ComponentProps, type ReactNode } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';
import { RTL, tr } from '../lib/i18n';

// בשפות משמאל לימין: פסקה שמתחילה בשם עברי (שם העסק) לא תתהפך לימין
const LTR_STYLE = RTL ? null : ({ writingDirection: 'ltr' } as const);

function translate(children: ReactNode): ReactNode {
  // טקסט אחד שבנוי מכמה חלקים ("שלום " + שם) — מחברים ומתרגמים כמשפט אחד
  const arr = Children.toArray(children);
  if (arr.length > 1 && arr.every((c) => typeof c === 'string' || typeof c === 'number')) {
    const whole = arr.join('');
    const t = tr(whole);
    // לא נמצא כמשפט שלם ("תנאי שימוש — " + שם העסק) — מתרגמים כל חלק בנפרד
    if (t !== whole) return t;
    return arr.map((c) => (typeof c === 'string' ? tr(c) : c)).join('');
  }
  return Children.map(children, (c) => {
    if (typeof c === 'string') return tr(c);
    if (isValidElement(c) && c.type === Text) return c;
    if (isValidElement<{ children?: ReactNode }>(c) && c.type === RNText) return cloneElement(c, undefined, translate(c.props.children));
    return c;
  });
}

export function Text({ children, style, ...rest }: ComponentProps<typeof RNText>) {
  return <RNText {...rest} style={LTR_STYLE ? [LTR_STYLE, style] : style}>{translate(children)}</RNText>;
}

export function TextInput({ placeholder, ...rest }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput placeholder={placeholder ? tr(placeholder) : placeholder} {...rest} />;
}
