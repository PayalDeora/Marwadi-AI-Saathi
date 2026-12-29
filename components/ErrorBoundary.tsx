'use client';

import React from 'react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        // Last-resort recovery UI for client-only conversation failures.
        <div className="flex min-h-[320px] flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="w-full max-w-md rounded-3xl border-2 border-[#d9b968] bg-[linear-gradient(160deg,#fffdf8,#f5e4c3)] p-7 shadow-[0_24px_60px_rgba(24,6,18,0.42)]">
            <h2 className="font-display text-2xl text-[#741d2b]">
              Something went wrong
            </h2>
            <p className="mt-2 text-sm text-[#5c362e]">
              An error occurred while loading the conversation. Please try refreshing the page.
            </p>
            {this.state.error?.message && (
              <pre className="mt-4 max-h-32 overflow-auto rounded-xl border border-[#e3b2ac] bg-[#fdf0ee] p-3 text-left font-mono text-xs text-[#8a231c] whitespace-pre-wrap break-words">
                {this.state.error.message}
              </pre>
            )}
            <Button
              className="mt-5 bg-[#741d2b] text-[#fff8eb] hover:bg-[#581522]"
              onClick={() => window.location.reload()}
            >
              Refresh Page
            </Button>
          </div>
        </div>
      );
    }

    // Happy path: render the wrapped conversation subtree unchanged.
    return this.props.children;
  }
}
