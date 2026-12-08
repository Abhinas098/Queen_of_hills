import { createTheme } from '@mui/material/styles';

// The customer page has its own look, apart from the staff app: warm paper, deep pine and one accent
// (the restaurant's brand colour).

export const PINE = '#173a31';
// Headings in Poppins, everything else in Inter.
export const DISPLAY = 'Poppins, Inter, system-ui, sans-serif';
const BODY = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

const validColor = (value) => /^#[0-9a-fA-F]{6}$/.test(value || '');

export default function dineTheme(brandColor) {
  const accent = validColor(brandColor) ? brandColor : '#d9531e';
  return createTheme({
    palette: {
      primary: { main: accent, contrastText: '#ffffff' },
      secondary: { main: PINE, contrastText: '#ffffff' },
      background: { default: '#f7f3ec', paper: '#ffffff' },
      text: { primary: '#1f1b16', secondary: '#756c61' },
      divider: '#ece5da',
      success: { main: '#2e7d4f' }
    },
    shape: { borderRadius: 12 },
    typography: { fontFamily: BODY },
    components: {
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { textTransform: 'none', fontWeight: 700, borderRadius: 14 }, sizeLarge: { padding: '13px 20px', fontSize: '1rem' } }
      },
      MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
      MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: '#ffffff', borderRadius: 14 } } }
    }
  });
}
