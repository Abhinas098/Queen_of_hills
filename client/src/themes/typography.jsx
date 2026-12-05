// project imports
import { ThemeMode } from 'config';

export default function Typography(theme, borderRadius, fontFamily) {
  return {
    fontFamily,
    h6: {
      fontWeight: 600,
      color: theme.palette.mode === ThemeMode.DARK ? theme.palette.grey[100] : theme.palette.grey[900],
      fontSize: '0.75rem'
    },
    h5: {
      fontSize: '0.9375rem',
      color: theme.palette.mode === ThemeMode.DARK ? theme.palette.grey[100] : theme.palette.grey[900],
      fontWeight: 600
    },
    h4: {
      fontSize: '1.0625rem',
      color: theme.palette.mode === ThemeMode.DARK ? theme.palette.grey[100] : theme.palette.grey[900],
      fontWeight: 600
    },
    h3: {
      fontSize: '1.375rem',
      color: theme.palette.mode === ThemeMode.DARK ? theme.palette.grey[100] : theme.palette.grey[900],
      fontWeight: 600
    },
    h2: {
      fontSize: '1.875rem',
      lineHeight: 1.25,
      color: theme.palette.mode === ThemeMode.DARK ? theme.palette.grey[100] : theme.palette.grey[900],
      fontWeight: 700
    },
    h1: {
      fontSize: '2.5rem',
      lineHeight: 1.15,
      color: theme.palette.mode === ThemeMode.DARK ? theme.palette.grey[100] : theme.palette.grey[900],
      fontWeight: 700
    },
    subtitle1: {
      fontSize: '0.875rem',
      fontWeight: 600,
      color: theme.palette.text.dark
    },
    subtitle2: {
      fontSize: '0.8125rem',
      fontWeight: 400,
      color: theme.palette.text.secondary
    },
    caption: {
      fontSize: '0.75rem',
      color: theme.palette.text.secondary,
      fontWeight: 400
    },
    body1: {
      fontSize: '0.875rem',
      fontWeight: 400,
      lineHeight: 1.7
    },
    body2: {
      letterSpacing: '0em',
      fontWeight: 400,
      lineHeight: 1.6,
      color: theme.palette.text.primary
    },
    button: {
      textTransform: 'none',
      fontWeight: 600
    },
    customInput: {
      marginTop: 1,
      marginBottom: 1,
      '& > label': {
        top: 23,
        left: 0,
        color: theme.palette.grey[500],
        '&[data-shrink="false"]': {
          top: 5
        }
      },
      '& > div > input': {
        padding: '30.5px 14px 11.5px !important'
      },
      '& legend': {
        display: 'none'
      },
      '& fieldset': {
        top: 0
      }
    },
    mainContent: {
      backgroundColor: theme.palette.mode === ThemeMode.DARK ? theme.palette.dark[800] : theme.palette.grey[100],
      width: '100%',
      minHeight: 'calc(100vh - 88px)',
      flexGrow: 1,
      padding: '24px',
      marginTop: '88px',
      marginRight: '20px',
      borderRadius: `${borderRadius}px`
    },
    menuCaption: {
      fontSize: '0.75rem',
      letterSpacing: '0.08em',
      fontWeight: 700,
      color: theme.palette.text.secondary,
      padding: '4px 10px',
      textTransform: 'uppercase',
      marginTop: '12px'
    },
    subMenuCaption: {
      fontSize: '0.6875rem',
      fontWeight: 500,
      color: theme.palette.text.secondary,
      textTransform: 'capitalize'
    },
    commonAvatar: {
      cursor: 'pointer',
      borderRadius: '8px'
    },
    smallAvatar: {
      width: '22px',
      height: '22px',
      fontSize: '1rem'
    },
    mediumAvatar: {
      width: '34px',
      height: '34px',
      fontSize: '1.2rem'
    },
    largeAvatar: {
      width: '44px',
      height: '44px',
      fontSize: '1.5rem'
    }
  };
}
