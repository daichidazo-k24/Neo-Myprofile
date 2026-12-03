const accordionList = document.querySelector('.accordion-list');
const walker = document.querySelector('.walker');
const accordionItems = [...document.querySelectorAll('.accordion-item')];
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const canHoldClosingPanel = CSS.supports('selector(details::details-content)') &&
  CSS.supports('transition-behavior: allow-discrete');

if (accordionList && walker && accordionItems.length) {
  const state = {
    openItem: null,
    walkerItem: accordionItems[0],
    hangerItem: null,
    departingItem: null,
    motion: null,
    timer: null,
  };

  const nextItem = (item) => accordionItems[accordionItems.indexOf(item) + 1];

  const getHeadingPosition = (item) => {
    const trigger = item.querySelector('.accordion-trigger');

    return {
      left: item.offsetLeft + trigger.offsetLeft + 14,
      top: item.offsetTop + trigger.offsetTop - walker.offsetHeight + 25,
      distance: Math.max(0, trigger.offsetWidth - walker.offsetWidth - 28),
    };
  };

  const getSpritePosition = (sprite) => {
    const listRect = accordionList.getBoundingClientRect();
    const rect = sprite.getBoundingClientRect();

    return {
      left: rect.left - listRect.left + (rect.width - walker.offsetWidth) / 2,
      top: rect.top - listRect.top + (rect.height - walker.offsetHeight) / 2,
    };
  };

  const getCharacterPosition = () => {
    const hanger = state.hangerItem?.open && state.hangerItem.querySelector('.fole-hanger img');
    return getSpritePosition(hanger || walker);
  };

  const positionHanger = (item, left) => {
    const heading = getHeadingPosition(item);
    const alignedLeft = Math.max(heading.left, Math.min(left, heading.left + heading.distance));

    item.style.setProperty('--fole-x', `${alignedLeft - item.offsetLeft + walker.offsetWidth / 2}px`);
  };

  const clearDeparture = () => {
    const item = state.departingItem;
    if (!item) return;
    item.classList.remove('is-departing', 'is-collapsing');
    item.style.removeProperty('--departing-panel-height');
    item.style.removeProperty('--departing-hanger-height');
    item.querySelector('.accordion-panel').inert = false;
    state.departingItem = null;
  };

  const collapseDeparture = () => {
    const item = state.departingItem;
    if (!item) return;
    item.classList.replace('is-departing', 'is-collapsing');

    const collapses = item.getAnimations({ subtree: true })
      .filter(({ transitionProperty }) => transitionProperty === 'height' || transitionProperty === 'grid-template-rows');
    Promise.all(collapses.map((animation) => animation.finished)).then(() => {
      if (state.departingItem === item && item.classList.contains('is-collapsing')) clearDeparture();
    }, () => {});
  };

  const setWalkerPosition = ({ left, top }) => {
    walker.style.left = `${left}px`;
    walker.style.top = `${top}px`;
  };

  const setWalkerPose = (...classes) => {
    walker.className = ['walker', ...classes].join(' ');
  };

  const stopWalker = () => {
    window.clearTimeout(state.timer);
    state.motion?.cancel();
    state.motion = null;
    walker.style.removeProperty('--walk-phase');
    state.hangerItem?.classList.remove('is-fole-active');
    state.hangerItem = null;
  };

  const startWalking = (item, resumeLeft) => {
    state.walkerItem = item;
    const position = getHeadingPosition(item);
    setWalkerPosition(position);
    walker.style.setProperty('--walk-distance', `${position.distance}px`);

    if (resumeLeft !== undefined && position.distance > 0) {
      const progress = Math.max(0, Math.min(1, (resumeLeft - position.left) / position.distance));
      // walker-traverse moves from left to right between 3% and 45% of the loop.
      walker.style.setProperty('--walk-phase', `${-(.03 + .42 * progress)}`);
    }

    setWalkerPose('is-looping');
  };

  const animateWalker = (start, target, pose, finish, shrink = false) => {
    const dx = target.left - start.left;
    const dy = target.top - start.top;
    const walking = pose === 'is-walking-in';
    const duration = Math.min(680, Math.max(walking ? 140 : 240, Math.hypot(dx, dy) * 1.3));
    const frames = [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px)` }];
    const direction = dx < 0 ? 'is-facing-left' : 'is-facing-right';

    setWalkerPosition(start);
    walker.style.setProperty('--drop-duration', `${duration}ms`);
    setWalkerPose(pose, direction, ...(shrink ? ['is-shrinking'] : []));

    const motion = walker.animate(frames, {
      duration,
      easing: walking ? 'linear' : 'cubic-bezier(.3,.12,.3,1)',
      fill: 'forwards',
    });
    state.motion = motion;
    motion.finished.then(() => {
      if (state.motion !== motion) return;
      state.motion = null;
      setWalkerPosition(target);
      motion.cancel();
      finish();
    }, () => {});
  };

  const travelPose = (start, target, fromHanger) => {
    const dy = target.top - start.top;
    if (dy < -12) return 'is-up';
    if (dy > 12) return fromHanger ? 'is-dropping' : 'is-falling';
    return 'is-walking-in';
  };

  const travelWalker = (start, getTarget, finish, { fromHanger, skipJump = false, shrinkDrop = false }) => {
    const target = getTarget();
    const pose = travelPose(start, target, fromHanger);

    if (pose === 'is-up' && !fromHanger && !skipJump) {
      setWalkerPosition(start);
      setWalkerPose('is-jumping');
      state.timer = window.setTimeout(() => {
        const destination = getTarget();
        animateWalker(start, destination, 'is-up', () => finish(destination));
      }, 1000);
      return;
    }

    animateWalker(start, target, pose, () => finish(target), shrinkDrop && pose === 'is-dropping');
  };

  const dropToNextHeading = (item) => {
    if (!item.open || state.hangerItem !== item) return;

    const next = nextItem(item);
    const start = getCharacterPosition();
    const heading = getHeadingPosition(next);
    const target = { left: Math.max(heading.left, Math.min(start.left, heading.left + heading.distance)), top: heading.top };
    stopWalker();
    state.walkerItem = next;

    animateWalker(start, target, 'is-dropping', () => {
      setWalkerPosition({ left: target.left, top: getHeadingPosition(next).top });
      setWalkerPose('is-hip');

      state.timer = window.setTimeout(() => {
        setWalkerPose('is-confused');
        state.timer = window.setTimeout(() => startWalking(next, getCharacterPosition().left), 650);
      }, 300);
    }, true);
  };

  const revealItem = (item, left) => {
    if (!item.open) return;
    positionHanger(item, left);
    item.classList.add('is-fole-active');
    item.classList.remove('is-travelling');
    collapseDeparture();
    setWalkerPose();
    state.hangerItem = item;

    if (nextItem(item) && !motionPreference.matches) {
      state.timer = window.setTimeout(() => dropToNextHeading(item), 2200);
    }
  };

  const travelToItem = (item, start, fromHanger, skipJump = false) => {
    const getTarget = () => {
      positionHanger(item, start.left);
      return getSpritePosition(item.querySelector('.fole-hanger img'));
    };
    travelWalker(start, getTarget, (target) => revealItem(item, target.left), { fromHanger, skipJump });
  };

  const selectItem = (item, animate = true) => {
    const previous = state.openItem;
    if (previous === item) return;
    const shouldAnimate = animate && !motionPreference.matches;

    // Read the visible sprite's position before closing its panel or cancelling its animation.
    const start = shouldAnimate ? getCharacterPosition() : null;
    const fromHanger = Boolean(state.hangerItem);
    const walkingItem = previous && state.walkerItem === previous ? nextItem(previous) ?? previous : state.walkerItem;
    stopWalker();
    clearDeparture();
    if (previous) {
      // Hold the old panel until arrival so a lower heading cannot jump above the departing sprite.
      const movesDown = item && accordionItems.indexOf(item) > accordionItems.indexOf(previous);
      if (shouldAnimate && canHoldClosingPanel && movesDown && previous.open && !previous.classList.contains('is-travelling')) {
        const panel = previous.querySelector('.accordion-panel');
        const hanger = previous.querySelector('.fole-hanger');
        const panelHeight = panel.getBoundingClientRect().height;
        const hangerHeight = hanger.getBoundingClientRect().height;
        previous.style.setProperty('--departing-panel-height', `${panelHeight}px`);
        previous.style.setProperty('--departing-hanger-height', `${hangerHeight}px`);
        previous.classList.add('is-departing');
        panel.inert = true;
        state.departingItem = previous;
      }
      previous.open = false;
      previous.classList.remove('is-travelling');
    }

    state.openItem = item;
    if (item) {
      item.classList.toggle('is-travelling', shouldAnimate);
      item.open = true;
      state.walkerItem = item;
      if (shouldAnimate) travelToItem(item, start, fromHanger);
      else revealItem(item, getHeadingPosition(item).left);
      return;
    }

    state.walkerItem = walkingItem;
    if (!shouldAnimate) {
      startWalking(walkingItem);
      return;
    }
    travelWalker(start, () => getHeadingPosition(walkingItem), () => startWalking(walkingItem), {
      fromHanger,
      shrinkDrop: true,
    });
  };

  const syncSelection = () => selectItem(accordionItems.find((item) => item.open) ?? null, false);

  for (const item of accordionItems) {
    item.querySelector('.accordion-trigger').addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      selectItem(item.open ? null : item);
    });

    // Reconcile native open changes without replaying a transition already started by a click.
    item.addEventListener('toggle', () => {
      if (item.open) selectItem(item, false);
      else if (state.openItem === item) syncSelection();
    });
  }

  const syncLayout = () => {
    accordionList.style.removeProperty('--trigger-width');
    const referenceTrigger = document.querySelector('#qualifications .accordion-trigger');
    if (referenceTrigger) {
      accordionList.style.setProperty('--trigger-width', `${referenceTrigger.getBoundingClientRect().width}px`);
    }

    if (state.openItem?.classList.contains('is-travelling')) {
      if (walker.classList.contains('is-jumping')) return;
      const start = getCharacterPosition();
      const ascending = walker.classList.contains('is-up');
      stopWalker();
      travelToItem(state.openItem, start, false, ascending);
    } else if (state.hangerItem) {
      positionHanger(state.hangerItem, getCharacterPosition().left);
    } else if (walker.classList.contains('is-looping')) {
      startWalking(state.walkerItem);
    }
  };

  syncLayout();
  startWalking(state.walkerItem);
  syncSelection();
  window.addEventListener('resize', syncLayout);
  document.fonts?.ready.then(syncLayout);
  motionPreference.addEventListener('change', () => {
    stopWalker();
    clearDeparture();
    if (state.openItem) {
      revealItem(state.openItem, getHeadingPosition(state.openItem).left);
    } else {
      startWalking(state.walkerItem);
    }
  });
}
