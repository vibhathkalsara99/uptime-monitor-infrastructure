import type { FC } from 'react';
import type { IPaginationMetadata } from '../types/monitor';

interface PaginationControlsProps {
  pagination: IPaginationMetadata;
  onPageChange: (nextPage: number) => void;
  isLoading?: boolean;
  ariaLabel?: string;
}

export const PaginationControls: FC<PaginationControlsProps> = ({
  pagination,
  onPageChange,
  isLoading = false,
  ariaLabel = 'Pagination',
}) => {
  if (pagination.totalPages <= 1) {
    return null;
  }

  return (
    <nav className="pagination-bar" aria-label={ariaLabel}>
      <button
        type="button"
        className="btn-secondary"
        onClick={() => onPageChange(pagination.page - 1)}
        disabled={!pagination.hasPreviousPage || isLoading}
        aria-label="Previous page"
      >
        ← Previous
      </button>

      <span className="pagination-info" aria-live="polite">
        Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
        {pagination.totalItems} total)
      </span>

      <button
        type="button"
        className="btn-secondary"
        onClick={() => onPageChange(pagination.page + 1)}
        disabled={!pagination.hasNextPage || isLoading}
        aria-label="Next page"
      >
        Next →
      </button>
    </nav>
  );
};

