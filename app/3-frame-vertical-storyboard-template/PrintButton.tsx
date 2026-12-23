'use client';

export default function PrintButton() {
  return (
    <button type='button' className='ss-primary' onClick={() => window.print()}>
      <svg width='21' height='21' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.8' strokeLinejoin='round' aria-hidden='true'>
        <path d='M6 9V3H18V9M6 17H3V9H21V17H18M6 14H18V21H6Z' />
        <path d='M16 11.5H18' />
      </svg>
      Print worksheet
    </button>
  );
}
