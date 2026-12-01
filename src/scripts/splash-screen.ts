declare global {
	interface Window {
		__feSplashPlayed?: boolean;
	}
}

export const SPLASH_REVEAL_EVENT = 'portfolio:splash-reveal';
export const SPLASH_DONE_EVENT = 'portfolio:splash-done';

// Standard motion timeline (matching unipc.ph's exact draw -> fill -> hold -> exit -> split curtain)
const DRAW_DURATION_MS = 1200;
const DRAW_STAGGER_SPREAD_MS = 500;
const FILL_START_MS = 1400;
const FILL_DURATION_MS = 500;
const FILL_STAGGER_SPREAD_MS = 300;
const LOGO_EXIT_START_MS = 2550;
const LOGO_EXIT_DURATION_MS = 450;
const CURTAIN_START_MS = 2900;
const CURTAIN_DURATION_MS = 900;
const DONE_CLEANUP_MS = 3920;

// Reduced-motion timeline (stationary outline draw -> fill -> gentle opacity fade, no sliding/scale)
const REDUCED_DRAW_DURATION_MS = 900;
const REDUCED_DRAW_STAGGER_MS = 350;
const REDUCED_FILL_START_MS = 1050;
const REDUCED_FILL_DURATION_MS = 420;
const REDUCED_FILL_STAGGER_MS = 200;
const REDUCED_REVEAL_MS = 2020;
const REDUCED_FADE_DURATION_MS = 480;
const REDUCED_DONE_MS = 2540;

let activeTimers: number[] = [];
let activeAnims: Animation[] = [];

function clearPendingSplash(): void {
	activeTimers.forEach((id) => window.clearTimeout(id));
	activeTimers = [];
	activeAnims.forEach((anim) => anim.cancel());
	activeAnims = [];
}

function finishSplash(overlay: HTMLElement | null): void {
	clearPendingSplash();
	delete document.documentElement.dataset.splash;
	overlay?.remove();
	window.dispatchEvent(new Event(SPLASH_DONE_EVENT));
}

export function initSplashScreen(): void {
	const root = document.documentElement;
	const overlay = document.querySelector<HTMLElement>('[data-splash-overlay]');

	// Only run when the inline pre-paint script activated the splash.
	if (root.dataset.splash !== 'active' || !overlay) {
		overlay?.remove();
		return;
	}

	// Prevent duplicate initialization on the same overlay instance.
	if (overlay.dataset.splashRunning === '1') return;
	overlay.dataset.splashRunning = '1';
	window.__feSplashPlayed = true;

	const leftPanel = overlay.querySelector<HTMLElement>('[data-splash-panel="left"]');
	const rightPanel = overlay.querySelector<HTMLElement>('[data-splash-panel="right"]');
	const logoWrap = overlay.querySelector<HTMLElement>('[data-splash-logo]');
	const paths = Array.from(overlay.querySelectorAll<SVGPathElement>('[data-splash-path]'));

	if (!leftPanel || !rightPanel || !logoWrap || paths.length === 0) {
		finishSplash(overlay);
		return;
	}

	const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const denominator = Math.max(1, paths.length - 1);

	// Cancel cleanly if Astro swaps pages mid-splash.
	document.addEventListener(
		'astro:before-swap',
		() => {
			finishSplash(overlay);
		},
		{ once: true }
	);

	// Start on next frame so initial dashoffset=1 state is painted cleanly before animating.
	requestAnimationFrame(() => {
		if (!overlay.isConnected || root.dataset.splash !== 'active') return;

		if (prefersReducedMotion) {
			// Stationary outline draw -> color fill-in -> gentle opacity fade (zero screen translation/scale)
			paths.forEach((path, index) => {
				const progress = index / denominator;

				activeAnims.push(
					path.animate([{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], {
						delay: progress * REDUCED_DRAW_STAGGER_MS,
						duration: REDUCED_DRAW_DURATION_MS,
						easing: 'cubic-bezier(0.45, 0, 0.55, 1)',
						fill: 'forwards',
					})
				);

				activeAnims.push(
					path.animate(
						[
							{ fillOpacity: 0, strokeOpacity: 1 },
							{ fillOpacity: 1, strokeOpacity: 0 },
						],
						{
							delay: REDUCED_FILL_START_MS + progress * REDUCED_FILL_STAGGER_MS,
							duration: REDUCED_FILL_DURATION_MS,
							easing: 'cubic-bezier(0.55, 0, 1, 0.45)',
							fill: 'forwards',
						}
					)
				);
			});

			activeAnims.push(
				overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
					delay: REDUCED_REVEAL_MS,
					duration: REDUCED_FADE_DURATION_MS,
					easing: 'ease-out',
					fill: 'forwards',
				})
			);

			activeTimers.push(
				window.setTimeout(() => {
					root.dataset.splash = 'revealing';
					window.dispatchEvent(new Event(SPLASH_REVEAL_EVENT));
				}, REDUCED_REVEAL_MS)
			);

			activeTimers.push(
				window.setTimeout(() => {
					finishSplash(overlay);
				}, REDUCED_DONE_MS)
			);
			return;
		}

		// Phase 1: Staggered outline stroke draw (left-to-right across FE facets & [FRANCIS [ENTERINA])
		// Phase 2: Overlapping staggered color fill-in + stroke fade-out
		paths.forEach((path, index) => {
			const progress = index / denominator;

			activeAnims.push(
				path.animate([{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], {
					delay: progress * DRAW_STAGGER_SPREAD_MS,
					duration: DRAW_DURATION_MS,
					easing: 'cubic-bezier(0.45, 0, 0.55, 1)',
					fill: 'forwards',
				})
			);

			activeAnims.push(
				path.animate(
					[
						{ fillOpacity: 0, strokeOpacity: 1 },
						{ fillOpacity: 1, strokeOpacity: 0 },
					],
					{
						delay: FILL_START_MS + progress * FILL_STAGGER_SPREAD_MS,
						duration: FILL_DURATION_MS,
						easing: 'cubic-bezier(0.55, 0, 1, 0.45)',
						fill: 'forwards',
					}
				)
			);
		});

		// Phase 3 (2200ms - 2550ms): Clean 350ms hold with full solid FE + [FRANCIS [ENTERINA]

		// Phase 4: Logo recedes gently (scale 1 -> 0.92 + fade out)
		activeAnims.push(
			logoWrap.animate(
				[
					{ opacity: 1, transform: 'scale(1)' },
					{ opacity: 0, transform: 'scale(0.92)' },
				],
				{
					delay: LOGO_EXIT_START_MS,
					duration: LOGO_EXIT_DURATION_MS,
					easing: 'cubic-bezier(0.55, 0, 1, 0.45)',
					fill: 'forwards',
				}
			)
		);

		// Phase 5: Split-curtain white panels slide horizontally outward to unveil the portfolio
		activeAnims.push(
			leftPanel.animate(
				[
					{ transform: 'translate3d(0, 0, 0)' },
					{ transform: 'translate3d(-101%, 0, 0)' },
				],
				{
					delay: CURTAIN_START_MS,
					duration: CURTAIN_DURATION_MS,
					easing: 'cubic-bezier(0.7, 0, 0.3, 1)',
					fill: 'forwards',
				}
			)
		);

		activeAnims.push(
			rightPanel.animate(
				[
					{ transform: 'translate3d(0, 0, 0)' },
					{ transform: 'translate3d(101%, 0, 0)' },
				],
				{
					delay: CURTAIN_START_MS,
					duration: CURTAIN_DURATION_MS,
					easing: 'cubic-bezier(0.7, 0, 0.3, 1)',
					fill: 'forwards',
				}
			)
		);

		// Sync hero portrait mosaic & typography right as curtains begin parting
		activeTimers.push(
			window.setTimeout(() => {
				root.dataset.splash = 'revealing';
				window.dispatchEvent(new Event(SPLASH_REVEAL_EVENT));
			}, CURTAIN_START_MS)
		);

		// Final unmount and scroll restore
		activeTimers.push(
			window.setTimeout(() => {
				finishSplash(overlay);
			}, DONE_CLEANUP_MS)
		);
	});
}
