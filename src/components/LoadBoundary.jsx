import React from 'react'

// Shown when the reader's code cannot be downloaded, for example on a lost connection
export default class LoadBoundary extends React.Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('[Reader] Could not open:', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="centered" role="alert">
        <h2>The book did not open</h2>
        <p className="soft">Check your internet connection, then load the page again. Your books are still here.</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Load again</button>
      </div>
    )
  }
}
