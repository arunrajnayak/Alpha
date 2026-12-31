'use client';

import type { ReactNode } from 'react';
import { AlertDialog, Button, Modal } from '@heroui/react';
import { X } from 'lucide-react';
import { usePhoneLayout } from '@/hooks/usePhoneLayout';

export type AlphaModalSize = 'xs' | 'sm' | 'md' | 'lg' | 'cover' | 'full';

export interface AlphaModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  size?: AlphaModalSize;
  /** Fullscreen on phones (or always when fullScreen is true). */
  fullScreen?: boolean;
  /** Slide up as a bottom sheet on phones instead of a centered dialog. */
  mobileSheet?: boolean;
  /** Prevent backdrop click dismissal. */
  disableBackdropClose?: boolean;
  /** Prevent Escape key dismissal. */
  disableEscape?: boolean;
  /** Hide the default close X trigger in the header. */
  hideCloseButton?: boolean;
  className?: string;
  bodyClassName?: string;
  headerClassName?: string;
  footerClassName?: string;
  /** Override max width on desktop (e.g. "max-w-4xl"). */
  maxWidthClass?: string;
  /** Scroll mode inside Modal.Container. */
  scroll?: 'inside' | 'outside';
  /** Accessibility label if no visible title is rendered. */
  'aria-label'?: string;
  /** ID of the element labeling the dialog. */
  'aria-labelledby'?: string;
}

export function AlphaModal({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
  size = 'md',
  fullScreen = false,
  mobileSheet = false,
  disableBackdropClose = false,
  disableEscape = false,
  hideCloseButton = false,
  className = '',
  bodyClassName = '',
  headerClassName = '',
  footerClassName = '',
  maxWidthClass,
  scroll = 'inside',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: AlphaModalProps) {
  const isPhone = usePhoneLayout();
  const useFull = fullScreen;
  const useSheet = !useFull && mobileSheet && isPhone;

  return (
    <Modal.Backdrop
      isOpen={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      isDismissable={!disableBackdropClose}
      isKeyboardDismissDisabled={disableEscape}
      variant="blur"
      className="alpha-modal-backdrop z-[1100]"
    >
      <Modal.Container
        size={useFull ? 'full' : size}
        scroll={scroll}
        placement={useSheet ? 'bottom' : 'center'}
        className={useFull ? 'p-0' : useSheet ? 'p-0' : 'p-3 sm:p-4'}
      >
        <Modal.Dialog
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          className={`alpha-modal-dialog ${useFull ? 'rounded-none h-dvh w-screen max-w-none' : ''} ${
            useSheet ? 'alpha-modal-sheet w-full max-w-none max-h-[92dvh]' : maxWidthClass ?? ''
          } flex flex-col overflow-hidden ${className}`}
        >
          {(title || !hideCloseButton) && (
            <Modal.Header
              className={`flex items-start justify-between gap-3 px-5 py-4 border-b border-border shrink-0 ${headerClassName}`}
            >
              <div className="min-w-0 flex-1">
                {title && (
                  <Modal.Heading className="panel-title text-foreground flex items-center gap-2">
                    {title}
                  </Modal.Heading>
                )}
                {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
              </div>
              {!hideCloseButton && (
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label="Close"
                  onPress={onClose}
                  className="shrink-0 text-muted-foreground hover:text-foreground -mr-1.5 -mt-1"
                >
                  <X className="size-4" />
                </Button>
              )}
            </Modal.Header>
          )}
          <Modal.Body className={`flex-1 min-h-0 overflow-y-auto px-5 py-4 ${bodyClassName}`}>
            {children}
          </Modal.Body>
          {footer && (
            <Modal.Footer
              className={`flex items-center justify-end gap-2 px-5 py-3.5 border-t border-border shrink-0 ${footerClassName}`}
            >
              {footer}
            </Modal.Footer>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export interface AlphaAlertDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: ReactNode;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  status?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
  isPending?: boolean;
}

export function AlphaAlertDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  status = 'danger',
  isPending = false,
}: AlphaAlertDialogProps) {
  return (
    <AlertDialog.Backdrop
      isOpen={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isPending) onClose();
      }}
      isDismissable={!isPending}
      isKeyboardDismissDisabled={isPending}
      variant="blur"
      className="alpha-modal-backdrop z-[1150]"
    >
      <AlertDialog.Container placement="center" size="sm" className="p-4">
        <AlertDialog.Dialog className="alpha-modal-dialog w-full max-w-md p-0 overflow-hidden">
          <AlertDialog.Header className="flex items-center gap-3 px-5 pt-5 pb-2">
            <AlertDialog.Icon status={status} />
            <AlertDialog.Heading className="panel-title text-foreground">
              {title}
            </AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="px-5 py-2 text-sm text-muted-foreground">
            {description}
          </AlertDialog.Body>
          <AlertDialog.Footer className="flex items-center justify-end gap-2 px-5 py-4 mt-2 border-t border-border">
            <Button variant="ghost" isDisabled={isPending} onPress={onClose}>
              {cancelLabel}
            </Button>
            <Button
              variant={status === 'danger' ? 'danger' : 'primary'}
              isDisabled={isPending}
              onPress={() => void onConfirm()}
            >
              {isPending ? 'Working…' : confirmLabel}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
