import { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';

// Under a paged table: loads the next block when it scrolls into view.
export default function PagedListFooter({ list }) {
  const { loading, error, hasMore, loadMore, reload, rows } = list;
  const ref = useRef(null);

  useEffect(() => {
    if (!hasMore || loading || error || !ref.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && loadMore(), { rootMargin: '200px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [hasMore, loading, error, loadMore, rows.length]);

  if (!hasMore && !loading && !error) return null;

  return (
    <Box ref={ref} sx={{ py: 2, px: 2, textAlign: 'center' }}>
      {loading && <CircularProgress size={26} />}
      {error && (
        <>
          <Typography variant="body2" color="error">
            {error}
          </Typography>
          <Button size="small" onClick={reload}>
            Retry
          </Button>
        </>
      )}
    </Box>
  );
}

PagedListFooter.propTypes = { list: PropTypes.object.isRequired };
