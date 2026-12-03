const accordionList = document.querySelector('.accordion-list');
const walker = document.querySelector('.walker');
const accordionItems = [...document.querySelectorAll('.accordion-item')];
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const compactLayout = window.matchMedia('(max-width: 600px)');
const canHoldClosingPanel = CSS.supports('selector(details::details-content)') &&
  CSS.supports('transition-behavior: allow-discrete');

if (accordionList && walker && accordionItems.length) {
  const walkCycleDuration = 7500;
  const jumpHoldDuration = 1000;
  const roleBeforeDropDuration = Math.round(220 * 2 / 3);
  const state = {
    openItem: null,
    pendingSelection: null,
    walkerItem: accordionItems[0],
    hangerItem: null,
    departingItem: null,
    deferredNativeClose: null,
    motion: null,
    ascentFrame: null,
    timer: null,
  };

  const nextItem = (item) => accordionItems[accordionItems.indexOf(item) + 1];

  const getHeadingPosition = (item, { walking = false } = {}) => {
    const trigger = item.querySelector('.accordion-trigger');
    const { width, height } = trigger.getBoundingClientRect();
    const walkerWidth = walker.offsetWidth;
    // The walking path follows the straight top edge between the two rounded ends.
    const edgeInset = walking ? Math.min(width, height) / 2 : walkerWidth * .39;

    return {
      left: item.offsetLeft + trigger.offsetLeft + edgeInset - walkerWidth / 2,
      top: item.offsetTop + trigger.offsetTop - walker.offsetHeight + 25,
      distance: Math.max(0, width - 2 * edgeInset),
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
    return alignedLeft;
  };

  const getHangerTop = (item) => {
    const spriteStyle = getComputedStyle(item.querySelector('.fole-hanger img'));
    const itemBottom = item.getBoundingClientRect().bottom - accordionList.getBoundingClientRect().top;
    return itemBottom + parseFloat(spriteStyle.top) + (parseFloat(spriteStyle.height) - walker.offsetHeight) / 2;
  };

  const clearDeparture = () => {
    const item = state.departingItem;
    if (!item) return;
    if (state.deferredNativeClose) {
      item.open = false;
      if (state.deferredNativeClose.name !== null) item.setAttribute('name', state.deferredNativeClose.name);
      state.deferredNativeClose = null;
    }
    item.classList.remove('is-departing', 'is-collapsing');
    item.style.removeProperty('--departing-panel-height');
    item.style.removeProperty('--departing-hanger-height');
    item.querySelector('.accordion-panel').inert = false;
    state.departingItem = null;
  };

  const holdDeparture = (item, keepOpen = false) => {
    const panel = item.querySelector('.accordion-panel');
    const hanger = item.querySelector('.fole-hanger');
    const panelHeight = panel.getBoundingClientRect().height;
    const hangerHeight = hanger.getBoundingClientRect().height;
    item.style.setProperty('--departing-panel-height', `${panelHeight}px`);
    item.style.setProperty('--departing-hanger-height', `${hangerHeight}px`);
    item.classList.add('is-departing');
    panel.inert = true;
    state.departingItem = item;
    if (keepOpen) {
      // Keep the content renderable during collapse on browsers without ::details-content.
      state.deferredNativeClose = { name: item.getAttribute('name') };
      item.removeAttribute('name');
    }
  };

  const collapseDeparture = () => {
    const item = state.departingItem;
    if (!item) return 0;
    // Commit the held pixel heights before transitioning them to zero.
    item.getBoundingClientRect();
    item.classList.replace('is-departing', 'is-collapsing');

    const collapses = item.getAnimations({ subtree: true })
      .filter(({ transitionProperty }) => transitionProperty === 'height' || transitionProperty === 'grid-template-rows');
    Promise.allSettled(collapses.map((animation) => animation.finished)).then(() => {
      if (state.departingItem === item && item.classList.contains('is-collapsing')) clearDeparture();
    });
    return Math.max(0, ...collapses.map((animation) => animation.effect.getComputedTiming().endTime));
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
    if (state.ascentFrame !== null) window.cancelAnimationFrame(state.ascentFrame);
    state.ascentFrame = null;
    state.pendingSelection = null;
    state.motion?.cancel();
    state.motion = null;
    walker.style.removeProperty('--walk-delay');
    walker.style.removeProperty('transform');
    state.hangerItem?.classList.remove('is-fole-active');
    state.hangerItem = null;
  };

  const startWalking = (item, resumeLeft, facingLeft = false) => {
    state.walkerItem = item;
    const position = getHeadingPosition(item, { walking: true });
    setWalkerPosition(position);

    if (motionPreference.matches) {
      setWalkerPose();
      return;
    }

    const alignedLeft = Math.max(position.left, Math.min(resumeLeft ?? position.left, position.left + position.distance));
    if (resumeLeft !== undefined && Math.abs(resumeLeft - alignedLeft) > .5) {
      animateWalker({ left: resumeLeft, top: position.top }, { left: alignedLeft, top: position.top }, 'is-walking-in',
        () => startWalking(item, alignedLeft, resumeLeft > alignedLeft));
      return;
    }

    const forwardStart = .03;
    const rightEdge = .45;
    const returnStart = .5;
    const leftEdge = .95;
    const frames = [
      { offset: 0, transform: 'translate(0, 0)' },
      { offset: forwardStart, transform: 'translate(0, 0)' },
      { offset: rightEdge, transform: `translate(${position.distance}px, -2px)` },
      { offset: returnStart, transform: `translate(${position.distance}px, 0)` },
      { offset: leftEdge, transform: 'translate(0, -2px)' },
      { offset: 1, transform: 'translate(0, 0)' },
    ];

    if (state.motion && walker.classList.contains('is-looping')) {
      state.motion.effect.setKeyframes(frames);
      return;
    }

    let phase = 0;
    if (resumeLeft !== undefined && position.distance > 0) {
      const progress = (alignedLeft - position.left) / position.distance;
      phase = facingLeft
        ? returnStart + (leftEdge - returnStart) * (1 - progress)
        : forwardStart + (rightEdge - forwardStart) * progress;
    }
    const delay = -phase * walkCycleDuration;
    walker.style.setProperty('--walk-period', `${walkCycleDuration}ms`);
    walker.style.setProperty('--walk-delay', `${delay}ms`);
    setWalkerPose('is-looping');

    const motion = walker.animate(frames, { id: 'walker-traverse', duration: walkCycleDuration, delay, iterations: Infinity });
    state.motion = motion;
    const startTime = document.timeline.currentTime;
    if (startTime === null) return;

    // Start the movement and sprite changes on the same frame, including after resuming mid-walk.
    motion.startTime = startTime;
    for (const animation of walker.getAnimations({ subtree: true })) {
      if (animation.animationName === 'walker-direction' || animation.animationName === 'walker-turning') {
        animation.startTime = startTime;
      }
    }
  };

  const animateMobileAscent = (start, duration, getLanding, finish) => {
    const startedAt = performance.now();
    const update = (now) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / duration));

      if (progress === 1) {
        if (state.departingItem?.classList.contains('is-collapsing')) clearDeparture();
        const landing = getLanding();
        state.ascentFrame = null;
        walker.style.removeProperty('transform');
        setWalkerPosition(landing);
        finish(landing);
        return;
      }

      // The heading can move while the old panel closes. Stop at its current height.
      const landing = getLanding();
      const eased = 1 - (1 - progress) ** 2;
      const dy = Math.min(0, landing.top - start.top) * eased;
      const dx = (landing.left - start.left) * eased;
      walker.style.transform = `translate(${dx}px, ${dy}px)`;
      state.ascentFrame = window.requestAnimationFrame(update);
    };
    state.ascentFrame = window.requestAnimationFrame(update);
  };

  const animateWalker = (start, target, pose, finish, shrink = false, minDuration = 0, getLanding) => {
    const dx = target.left - start.left;
    const dy = target.top - start.top;
    const walking = pose === 'is-walking-in';
    const duration = Math.max(minDuration, Math.min(680, Math.max(walking ? 140 : 240, Math.hypot(dx, dy) * 1.3)));
    const frames = [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px)` }];
    const direction = dx < 0 ? 'is-facing-left' : 'is-facing-right';

    setWalkerPosition(start);
    walker.style.setProperty('--drop-duration', `${duration}ms`);
    setWalkerPose(pose, direction, ...(shrink ? ['is-shrinking'] : []));

    if (pose === 'is-up' && compactLayout.matches && getLanding) {
      animateMobileAscent(start, duration, getLanding, finish);
      return;
    }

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
      finish(target);
    }, () => {});
  };

  const travelPose = (start, target) => {
    const dy = target.top - start.top;
    if (dy < -12) return 'is-up';
    if (dy > 12) return 'is-dropping';
    return 'is-walking-in';
  };

  const topAfterClosing = (item, top, closingItem) => {
    if (accordionItems.indexOf(item) <= accordionItems.indexOf(closingItem)) return top;
    const panelHeight = closingItem.querySelector('.accordion-panel').getBoundingClientRect().height;
    const hangerHeight = closingItem.querySelector('.fole-hanger').getBoundingClientRect().height;
    return top - panelHeight - hangerHeight;
  };

  const travelWalker = (start, getTarget, finish, {
    fromHanger, fromWalking, skipJump, shrinkDrop, verticalAscent, minDuration,
  } = {}) => {
    const target = getTarget();
    const pose = travelPose(start, target);
    const jump = pose === 'is-up' && !fromHanger && !skipJump;
    const turn = pose === 'is-dropping' && fromWalking;
    const alignArrival = (destination) => verticalAscent && pose === 'is-up'
      ? { ...destination, left: start.left }
      : destination;
    const move = (destination) => {
      animateWalker(start, alignArrival(destination), pose, (arrival) => finish(arrival, pose),
        shrinkDrop && pose === 'is-dropping', minDuration, () => alignArrival(getTarget(false)));
    };

    if (jump || turn) {
      setWalkerPosition(start);
      setWalkerPose(jump ? 'is-jumping' : 'is-turning');
      state.timer = window.setTimeout(() => move(getTarget()), jump ? jumpHoldDuration : roleBeforeDropDuration);
      return;
    }

    move(target);
  };

  const dropToNextHeading = (item) => {
    if (!item.open || state.hangerItem !== item) return;

    const next = nextItem(item);
    const start = getCharacterPosition();
    const heading = getHeadingPosition(next, { walking: true });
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

  const travelToItem = (item, start, departure) => {
    const getTarget = (settled = true) => {
      const left = positionHanger(item, start.left);
      const target = compactLayout.matches
        ? { left, top: getHangerTop(item) }
        : getSpritePosition(item.querySelector('.fole-hanger img'));
      if (settled && departure?.skipJump && state.departingItem?.classList.contains('is-collapsing')) {
        target.top = topAfterClosing(item, target.top, state.departingItem);
      }
      return target;
    };
    travelWalker(start, getTarget, (target) => revealItem(item, target.left), departure);
  };

  const selectItem = (item, animate = true, afterJump) => {
    const previous = state.openItem;
    if (previous === item || (animate && !afterJump && state.pendingSelection?.item === item)) return;
    const shouldAnimate = animate && !motionPreference.matches;

    // Read the visible sprite's position before closing its panel or cancelling its animation.
    const start = shouldAnimate ? getCharacterPosition() : null;
    const fromHanger = Boolean(state.hangerItem);
    const fromWalking = walker.matches('.is-looping, .is-walking-in');
    const facingLeft = afterJump?.facingLeft ?? (fromWalking && (walker.classList.contains('is-facing-left') ||
      (state.motion?.id === 'walker-traverse' && state.motion.effect.getComputedTiming().progress >= .5)));
    const walkingItem = previous && state.walkerItem === previous ? nextItem(previous) ?? previous : state.walkerItem;
    stopWalker();
    clearDeparture();
    const movesDown = previous && item && accordionItems.indexOf(item) > accordionItems.indexOf(previous);
    const canAnimateDeparture = shouldAnimate && previous?.open && !previous.classList.contains('is-travelling');
    const canHold = canAnimateDeparture && canHoldClosingPanel;

    if (shouldAnimate && previous?.open && !fromHanger && !afterJump) {
      let top = getHeadingPosition(walkingItem, { walking: true }).top;
      if (item) top = getHangerTop(item);
      // Measure the destination in the layout it will have once the old panel closes.
      if (!(movesDown && canHold)) top = topAfterClosing(item ?? walkingItem, top, previous);
      if (travelPose(start, { top }) === 'is-up') {
        const pending = { item };
        state.pendingSelection = pending;
        setWalkerPosition(start);
        setWalkerPose('is-jumping');
        state.timer = window.setTimeout(() => {
          if (state.pendingSelection === pending) selectItem(item, true, { facingLeft });
        }, jumpHoldDuration);
        return;
      }
    }

    if (previous) {
      // Preserve the panel's size for a timed collapse or to keep a lower heading in place.
      const keepOpen = afterJump && canAnimateDeparture && !canHoldClosingPanel;
      if ((canHold && movesDown) || (canAnimateDeparture && afterJump)) holdDeparture(previous, keepOpen);
      if (!keepOpen) previous.open = false;
      previous.classList.remove('is-travelling');
    }

    const skipJump = Boolean(afterJump);
    const minDuration = skipJump ? collapseDeparture() : 0;
    state.openItem = item;
    if (item) {
      item.classList.toggle('is-travelling', shouldAnimate);
      item.open = true;
      state.walkerItem = item;
      if (shouldAnimate) travelToItem(item, start, { fromHanger, fromWalking, skipJump, minDuration });
      else revealItem(item, getHeadingPosition(item).left);
      return;
    }

    state.walkerItem = walkingItem;
    if (!shouldAnimate) {
      startWalking(walkingItem);
      return;
    }
    const getDestination = (settled = true) => {
      const target = getHeadingPosition(walkingItem, { walking: true });
      if (settled && afterJump && state.departingItem === previous) target.top = topAfterClosing(walkingItem, target.top, previous);
      return target;
    };
    travelWalker(start, getDestination, (target, pose) => startWalking(walkingItem, target.left, pose === 'is-up' && facingLeft), {
      fromHanger,
      fromWalking,
      skipJump,
      minDuration,
      shrinkDrop: true,
      verticalAscent: true,
    });
  };

  const syncSelection = () => selectItem(accordionItems.find((item) => item.open) ?? null, false);

  for (const item of accordionItems) {
    item.querySelector('.accordion-trigger').addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      const selected = item.open && (state.departingItem !== item || !state.deferredNativeClose);
      selectItem(selected ? null : item);
    });

    // Reconcile native open changes without replaying a transition already started by a click.
    item.addEventListener('toggle', () => {
      if (state.deferredNativeClose && state.departingItem === item) return;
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

    if (state.ascentFrame !== null) return;

    if (state.openItem?.classList.contains('is-travelling')) {
      if (walker.matches('.is-jumping, .is-turning')) return;
      const start = getCharacterPosition();
      const ascending = walker.classList.contains('is-up');
      stopWalker();
      travelToItem(state.openItem, start, { skipJump: ascending });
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
    if (state.pendingSelection) {
      selectItem(state.pendingSelection.item, false);
      return;
    }
    stopWalker();
    clearDeparture();
    if (state.openItem) {
      revealItem(state.openItem, getHeadingPosition(state.openItem).left);
    } else {
      startWalking(state.walkerItem);
    }
  });
}
