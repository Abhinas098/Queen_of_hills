import { useCallback, useEffect, useState } from 'react';

import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';

import { IconBuildingSkyscraper, IconDotsVertical, IconPlus, IconSettings, IconTrash } from '@tabler/icons-react';

import axios from '../../utils/axios';
import CreateGroupDialog from './CreateGroupDialog';
import EditGroupDialog from './EditGroupDialog';

function GroupAvatar({ name }) {
  const letter = (name || '?').charAt(0).toUpperCase();
  const colors = ['#1976d2', '#388e3c', '#f57c00', '#7b1fa2', '#c62828', '#00838f'];
  const color = colors[letter.charCodeAt(0) % colors.length];
  return (
    <Avatar sx={{ width: 32, height: 32, bgcolor: color, fontSize: 14, fontWeight: 700 }}>
      {letter}
    </Avatar>
  );
}

function DeleteConfirmDialog({ group, open, onClose, onConfirm, loading }) {
  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="h5" fontWeight={700}>Delete Group</Typography>
      </DialogTitle>
      <DialogContent>
        <Typography color="text.secondary">
          Delete <strong>{group?.groupName}</strong>? Its {group?.propertyCount || 0} linked
          {group?.propertyCount === 1 ? ' property is' : ' properties are'} <strong>not</strong>{' '}
          deleted — they simply stop belonging to a group. The group admin login (if any) is removed.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
        <Button onClick={onClose} disabled={loading} variant="outlined" sx={{ borderRadius: 2, textTransform: 'none' }}>
          Cancel
        </Button>
        <Button
          onClick={onConfirm}
          disabled={loading}
          variant="contained"
          color="error"
          sx={{ borderRadius: 2, textTransform: 'none', minWidth: 100 }}
          startIcon={loading ? <CircularProgress size={14} color="inherit" /> : null}
        >
          {loading ? 'Deleting...' : 'Delete'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ActionsMenu({ group, onEdit, onDelete }) {
  const [anchor, setAnchor] = useState(null);
  const open = Boolean(anchor);
  const close = () => setAnchor(null);

  return (
    <>
      <IconButton size="small" onClick={(e) => setAnchor(e.currentTarget)}>
        <IconDotsVertical size={18} />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={open}
        onClose={close}
        PaperProps={{ elevation: 3, sx: { minWidth: 190, borderRadius: 2 } }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
      >
        <MenuItem onClick={() => { onEdit(group); close(); }} sx={{ gap: 1.5, fontSize: 14 }}>
          <IconSettings size={16} color="#555" />
          Manage Group
        </MenuItem>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem onClick={() => { onDelete(group); close(); }} sx={{ gap: 1.5, fontSize: 14, color: 'error.main' }}>
          <IconTrash size={16} />
          Delete
        </MenuItem>
      </Menu>
    </>
  );
}

export default function GroupsPage() {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [editGroup, setEditGroup] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
  const showToast = (message, severity = 'success') => setToast({ open: true, message, severity });

  const fetchGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/v1/super-admin/groups');
      setGroups(res.data.data || []);
    } catch {
      showToast('Failed to load groups', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchGroups(); }, [fetchGroups]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await axios.delete(`/api/v1/super-admin/groups/${deleteTarget.groupId}`);
      showToast(`"${deleteTarget.groupName}" deleted`);
      setDeleteTarget(null);
      fetchGroups();
    } catch (err) {
      showToast(err?.message || 'Delete failed', 'error');
    } finally {
      setDeleteLoading(false);
    }
  };

  const TABLE_HEADERS = ['#', 'Group', 'Owner Contact', 'Properties', 'Group Admin Login', 'Status', 'Actions'];

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      {/* Page header */}
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={3}>
        <Box>
          <Typography variant="h3" fontWeight={700}>Groups</Typography>
          <Typography variant="body2" color="text.secondary" mt={0.5}>
            Chains / multi-property owners — each property keeps its own isolated database; a
            group only links them for a consolidated, read-only owner dashboard (not built yet).
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<IconPlus size={18} />}
          onClick={() => setCreateOpen(true)}
          sx={{ borderRadius: 2, textTransform: 'none', px: 2.5, flexShrink: 0 }}
        >
          New Group
        </Button>
      </Stack>

      {/* Table */}
      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: 'grey.50' }}>
              {TABLE_HEADERS.map((h) => (
                <TableCell key={h} sx={{ fontWeight: 600, fontSize: 12, color: 'text.secondary', py: 1.5 }}>
                  {h}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={TABLE_HEADERS.length} align="center" sx={{ py: 6 }}>
                  <CircularProgress size={28} />
                </TableCell>
              </TableRow>
            ) : groups.length === 0 ? (
              <TableRow>
                <TableCell colSpan={TABLE_HEADERS.length} align="center" sx={{ py: 6 }}>
                  <Stack alignItems="center" spacing={1}>
                    <IconBuildingSkyscraper size={28} color="#bbb" />
                    <Typography color="text.secondary">No groups yet</Typography>
                  </Stack>
                </TableCell>
              </TableRow>
            ) : (
              groups.map((group, idx) => (
                <TableRow key={group.groupId} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ color: 'text.secondary', width: 40 }}>{idx + 1}</TableCell>

                  <TableCell>
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      <GroupAvatar name={group.groupName} />
                      <Box>
                        <Typography variant="body2" fontWeight={600}>{group.groupName}</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                          /{group.groupId}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>

                  <TableCell>
                    <Typography variant="body2">{group.ownerContact?.name || '—'}</Typography>
                    {(group.ownerContact?.email || group.ownerContact?.phone) && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {group.ownerContact?.email || group.ownerContact?.phone}
                      </Typography>
                    )}
                  </TableCell>

                  <TableCell>
                    <Chip label={`${group.propertyCount} propert${group.propertyCount === 1 ? 'y' : 'ies'}`} size="small" variant="outlined" sx={{ fontSize: 11 }} />
                  </TableCell>

                  <TableCell>
                    {group.groupAdmin ? (
                      <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>{group.groupAdmin.email}</Typography>
                    ) : (
                      <Typography variant="caption" color="text.secondary">Not set up</Typography>
                    )}
                  </TableCell>

                  <TableCell>
                    <Chip
                      label={group.active ? 'Active' : 'Inactive'}
                      size="small"
                      color={group.active ? 'success' : 'default'}
                      sx={{ fontWeight: 600, fontSize: 11 }}
                    />
                  </TableCell>

                  <TableCell>
                    <ActionsMenu group={group} onEdit={(g) => setEditGroup(g)} onDelete={(g) => setDeleteTarget(g)} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Create dialog */}
      <CreateGroupDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => { showToast('Group created successfully'); fetchGroups(); }}
      />

      {/* Manage (edit + group admin login) dialog */}
      <EditGroupDialog
        group={editGroup}
        open={Boolean(editGroup)}
        onClose={() => setEditGroup(null)}
        onSaved={(message) => { showToast(message || 'Group updated'); fetchGroups(); }}
      />

      {/* Delete confirmation */}
      <DeleteConfirmDialog
        group={deleteTarget}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleteLoading}
      />

      <Snackbar
        open={toast.open}
        autoHideDuration={3500}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={toast.severity} variant="filled" sx={{ borderRadius: 2 }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
