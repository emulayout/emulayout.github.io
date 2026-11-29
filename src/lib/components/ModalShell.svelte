<script lang="ts">
	import type { Snippet } from 'svelte';
	import { isTopOpenModal, lockPageScroll, trackOpenModal } from '$lib/modalScrollLock';
	import { portalToBody } from '$lib/portalToBody';

	interface Props {
		open: boolean;
		onClose: () => void;
		/** `id` of the dialog title element. */
		labelledBy: string;
		/** Extra classes for the dialog panel (width/height constraints). */
		panelClass?: string;
		/**
		 * Optional selector (scoped to the panel) for the control to focus on open.
		 * When set, that control receives ordinary focus instead of the first form field.
		 */
		initialFocusSelector?: string | null;
		/** Bump to re-run targeted focus while the modal stays open. */
		initialFocusToken?: number;
		children: Snippet;
	}

	let {
		open,
		onClose,
		labelledBy,
		panelClass = '',
		initialFocusSelector = null,
		initialFocusToken = 0,
		children
	}: Props = $props();

	let panelEl = $state<HTMLDivElement | undefined>(undefined);
	const modalToken = Symbol('modal-shell');

	const FOCUSABLE_SELECTOR = [
		'a[href]',
		'button:not([disabled])',
		'input:not([disabled]):not([type="hidden"])',
		'select:not([disabled])',
		'textarea:not([disabled])',
		'[tabindex]:not([tabindex="-1"])'
	].join(', ');

	function getFocusableElements(container: HTMLElement): HTMLElement[] {
		return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
			if (el.closest('[inert], [aria-hidden="true"]')) return false;
			if (el.getClientRects().length === 0) return false;
			const style = window.getComputedStyle(el);
			if (style.visibility === 'hidden' || style.display === 'none') return false;
			return true;
		});
	}

	/** Prefer the first visible form field; fall back to first focusable control, then the panel. */
	function getInitialFocus(container: HTMLElement): HTMLElement {
		const focusables = getFocusableElements(container);
		const formField = focusables.find((el) =>
			el.matches('input:not([type="hidden"]), select, textarea')
		);
		if (formField) return formField;

		const nonClose = focusables.find((el) => el.getAttribute('aria-label') !== 'Close');
		return nonClose ?? focusables[0] ?? container;
	}

	$effect(() => {
		if (!open) return;
		return trackOpenModal(modalToken);
	});

	$effect(() => {
		if (!open) return;

		const unlock = lockPageScroll();
		const previouslyFocused =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;

		function handleKeyDown(event: KeyboardEvent) {
			if (!isTopOpenModal(modalToken) || event.defaultPrevented) return;

			if (event.key === 'Escape') {
				event.preventDefault();
				onClose();
				return;
			}

			if (event.key !== 'Tab' || !panelEl) return;

			const focusables = getFocusableElements(panelEl);
			if (focusables.length === 0) {
				event.preventDefault();
				panelEl.focus();
				return;
			}

			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			const active = document.activeElement;

			if (event.shiftKey && (active === first || !panelEl.contains(active))) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && (active === last || !panelEl.contains(active))) {
				event.preventDefault();
				first.focus();
			}
		}

		document.addEventListener('keydown', handleKeyDown);

		return () => {
			document.removeEventListener('keydown', handleKeyDown);
			unlock();
			if (previouslyFocused && document.contains(previouslyFocused)) {
				previouslyFocused.focus();
			}
		};
	});

	$effect(() => {
		if (!open) return;
		const selector = initialFocusSelector;
		const token = initialFocusToken;
		void token;

		let frame: number | undefined;
		function cancelFocus() {
			window.clearTimeout(focusTimer);
			if (frame !== undefined) window.cancelAnimationFrame(frame);
			document.removeEventListener('keydown', yieldToInteraction, true);
			document.removeEventListener('pointerdown', yieldToInteraction, true);
			document.removeEventListener('focusin', yieldToInteraction, true);
		}
		function yieldToInteraction(event: Event) {
			if (event.target instanceof Node && panelEl?.contains(event.target)) cancelFocus();
		}

		// Wait for controls to mount, but let navigation or child focus inside the dialog keep ownership.
		const focusTimer = window.setTimeout(() => {
			frame = window.requestAnimationFrame(() => {
				frame = window.requestAnimationFrame(() => {
					cancelFocus();
					if (!panelEl?.isConnected) return;
					if (!selector && panelEl.contains(document.activeElement)) return;
					const targeted = selector ? panelEl.querySelector<HTMLElement>(selector) : null;
					(targeted ?? getInitialFocus(panelEl)).focus({ preventScroll: true });
				});
			});
		}, 0);
		document.addEventListener('keydown', yieldToInteraction, true);
		document.addEventListener('pointerdown', yieldToInteraction, true);
		document.addEventListener('focusin', yieldToInteraction, true);
		return cancelFocus;
	});

	function blockBackgroundScroll(event: Event) {
		event.preventDefault();
	}
</script>

{#if open}
	<div use:portalToBody class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<div
			class="modal-backdrop absolute inset-0"
			role="presentation"
			onclick={onClose}
			onwheel={blockBackgroundScroll}
			ontouchmove={blockBackgroundScroll}
		></div>

		<div
			bind:this={panelEl}
			class="modal-panel relative z-10 flex min-h-0 w-full flex-col rounded-2xl {panelClass}"
			style="background-color: var(--bg-primary);"
			role="dialog"
			aria-modal="true"
			aria-labelledby={labelledBy}
			tabindex="-1"
		>
			{@render children()}
		</div>
	</div>
{/if}

<style>
	.modal-backdrop {
		background-color: rgb(0 0 0 / 0.42);
		backdrop-filter: blur(2px);
	}

	:global(html.dark) .modal-backdrop {
		background-color: rgb(0 0 0 / 0.72);
	}

	.modal-panel {
		border: 1px solid color-mix(in srgb, var(--border) 90%, transparent);
		box-shadow:
			0 20px 44px -12px rgb(20 18 15 / 0.24),
			0 4px 12px -4px rgb(20 18 15 / 0.08);
	}

	:global(html.dark) .modal-panel {
		box-shadow:
			0 24px 56px -12px rgb(0 0 0 / 0.78),
			inset 0 1px 0 rgb(255 255 255 / 0.06);
	}

	.modal-panel:focus {
		outline: none;
	}
</style>
