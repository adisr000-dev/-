import { SHOP } from './shop';

// הצבעים של כל מספרה נלקחים מקובץ ההגדרות שלה (shops/*.json)
export const colors = {
  bg: SHOP.backgroundColor || '#F6F4F0',
  card: '#FFFFFF',
  text: '#1A1A1A',
  muted: '#6B6B6B',
  border: '#E4E0D8',
  primary: SHOP.primaryColor || '#111111',
  primaryText: '#FFFFFF',
  accent: SHOP.accentColor || '#C8A04A',
  danger: '#C0392B',
  success: '#2E7D32',
};
export const radius = 14;
