// A game that fails shows a way back, never an empty screen: the guest's order page stays usable.
import { Component } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';

export default class GameBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('[Games]', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert
        severity="warning"
        action={
          <Button color="inherit" size="small" onClick={() => this.setState({ failed: false })}>
            Try again
          </Button>
        }
      >
        The game hit a problem. Your order is not affected.
      </Alert>
    );
  }
}

GameBoundary.propTypes = { children: PropTypes.node };
