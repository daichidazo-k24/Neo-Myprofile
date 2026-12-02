const accordionList = document.querySelector('.accordion-list');
const walker = document.querySelector('.walker');
const accordionItems = [...document.querySelectorAll('.accordion-item')];
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (accordionList && walker && accordionItems.length) {
  // Keep the open accordion separate from the character's current location and animation phase.
  const state = {
    openItem: accordionItems.find((item) => item.open) ?? null,
    walkerItem: accordionItems[0],
    walkerMode: 'idle',
    run: null,
  };
  let pendingUpTransition = null;
  const upwardRoutes = new Set([
    'works>qualifications', 'works>events', 'works>profile', 'works>about',
    'qualifications>events', 'qualifications>profile', 'qualifications>about',
    'events>profile', 'events>about',
    'profile>about',
  ]);

  const getWalkerPosition = (item) => {
    const trigger = item?.querySelector('.accordion-trigger');
    if (!trigger) return null;

    const listRect = accordionList.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();
    return {
      left: triggerRect.left - listRect.left + 14,
      top: triggerRect.top - listRect.top - walker.offsetHeight + 25,
      distance: Math.max(0, triggerRect.width - walker.offsetWidth - 28),
    };
  };

  const moveWalkerTo = (item) => {
    const position = getWalkerPosition(item);
    if (!position) return;
    walker.style.left = `${position.left}px`;
    walker.style.top = `${position.top}px`;
    walker.style.setProperty('--walk-distance', `${position.distance}px`);
  };

  const getCharacterPosition = (item, mode) => {
    const listRect = accordionList.getBoundingClientRect();
    const foleImage = mode === 'fole' && item?.querySelector('.fole-hanger img');
    const rect = foleImage?.getBoundingClientRect() ?? walker.getBoundingClientRect();
    return {
      left: rect.left - listRect.left + (rect.width - walker.offsetWidth) / 2,
      top: rect.top - listRect.top + (rect.height - walker.offsetHeight) / 2,
      mode,
    };
  };


  const clearRun = (run) => {
    if (!run) return;
    Object.values(run.timers).forEach((timer) => window.clearTimeout(timer));
    Object.values(run.listeners).forEach((handler) => {
      if (handler) walker.removeEventListener('animationend', handler);
    });
    run.timers = {};
    run.listeners = {};
    if (state.run === run) state.run = null;
  };

  const isCurrentRun = (run) =>
    state.run === run && state.openItem === run.owner && run.owner.open;

  const beginRun = (owner, mode) => {
    clearRun(state.run);
    const run = {
      owner,
      timers: {},
      listeners: {},
    };
    state.run = run;
    state.walkerItem = owner;
    state.walkerMode = mode;
    return run;
  };

  const schedule = (run, name, callback, delay) => {
    window.clearTimeout(run.timers[name]);
    run.timers[name] = window.setTimeout(() => {
      run.timers[name] = null;
      if (isCurrentRun(run)) callback();
    }, delay);
  };

  const listenForAnimation = (run, name, animationName, callback) => {
    const handler = (event) => {
      if (event.target !== walker || event.animationName !== animationName || !isCurrentRun(run)) return;
      walker.removeEventListener('animationend', handler);
      run.listeners[name] = null;
      callback();
    };
    run.listeners[name] = handler;
    walker.addEventListener('animationend', handler);
  };

  const clearWalkerModes = () => {
    walker.classList.remove(
      'is-looping', 'is-falling', 'is-dropping', 'is-hip', 'is-confused',
      'is-walking-in', 'is-facing-left', 'is-facing-right', 'is-jumping', 'is-jump-hold', 'is-up-moving', 'is-up'
    );
  };

  const startWalking = (item) => {
    if (!item) return;
    clearRun(state.run);
    clearWalkerModes();
    state.walkerItem = item;
    state.walkerMode = reduceMotion ? 'reduced-motion' : 'walking';
    if (reduceMotion) return;

    moveWalkerTo(item);
    void walker.offsetWidth;
    walker.classList.add('is-looping');
  };

  const cssTimeToMs = (value) => {
    const time = Number.parseFloat(value);
    return value.trim().endsWith('ms') ? time : time * 1000;
  };

  const getExpansionDuration = (panel) => {
    if (!panel) return 0;
    const style = window.getComputedStyle(panel);
    const durations = style.transitionDuration.split(',').map(cssTimeToMs);
    const delays = style.transitionDelay.split(',').map(cssTimeToMs);
    const count = Math.max(durations.length, delays.length);
    return Math.max(0, ...Array.from({ length: count }, (_, index) =>
      durations[index % durations.length] + delays[index % delays.length]
    ));
  };

  const finishExpansion = (run) => {
    const item = run.owner;
    if (!isCurrentRun(run)) return;
    state.walkerMode = 'fole';

    const itemIndex = accordionItems.indexOf(item);
    const nextItem = accordionItems[itemIndex + 1];
    if (item.id === 'works' || !nextItem) return;

    schedule(run, 'foleHold', () => {
      const hangerImage = item.querySelector('.fole-hanger img');
      const listRect = accordionList.getBoundingClientRect();
      const foleRect = hangerImage?.getBoundingClientRect();
      const target = getWalkerPosition(nextItem);

      if (!foleRect || !target || reduceMotion) {
        item.classList.remove('is-fole-active');
        startWalking(nextItem);
        return;
      }

      const startLeft = foleRect.left - listRect.left + (foleRect.width - walker.offsetWidth) / 2;
      const startTop = foleRect.top - listRect.top + (foleRect.height - walker.offsetHeight) / 2;
      const deltaY = target.top - startTop;
      item.classList.remove('is-fole-active');
      walker.style.left = `${startLeft}px`;
      walker.style.top = `${startTop}px`;
      walker.style.setProperty('--drop-x', '0px');
      walker.style.setProperty('--drop-y', `${deltaY}px`);
      walker.style.setProperty('--drop-mid-y', `${deltaY * 0.68}px`);
      clearWalkerModes();
      state.walkerMode = 'dropping';
      void walker.offsetWidth;
      walker.classList.add('is-dropping');

      listenForAnimation(run, 'drop', 'walker-drop', () => {
        startLandingSequence(run, nextItem, startLeft);
      });
    }, 2000);
  };

  const startLandingSequence = (run, nextItem, landedLeft) => {
    if (!isCurrentRun(run)) return;
    const target = getWalkerPosition(nextItem);
    if (!target) {
      startWalking(nextItem);
      return;
    }

    walker.style.left = `${landedLeft}px`;
    walker.style.top = `${target.top}px`;
    clearWalkerModes();
    state.walkerMode = 'landing';
    walker.classList.add('is-hip');

    schedule(run, 'hip', () => {
      walker.classList.remove('is-hip');
      walker.classList.add('is-confused');
      state.walkerMode = 'confused';

      schedule(run, 'confusion', () => {
        const walkInDistance = target.left - landedLeft;
        if (Math.abs(walkInDistance) < 1) {
          startWalking(nextItem);
          return;
        }

        walker.style.setProperty('--walk-in-x', `${walkInDistance}px`);
        walker.style.setProperty('--walk-in-duration', `${Math.min(1.1, Math.max(.25, Math.abs(walkInDistance) / 100))}s`);
        walker.classList.remove('is-confused');
        walker.classList.add('is-walking-in', walkInDistance < 0 ? 'is-facing-left' : 'is-facing-right');
        state.walkerMode = 'walking-in';
        listenForAnimation(run, 'walkIn', 'walker-walk-in', () => startWalking(nextItem));
      }, 1800);
    }, 500);
  };

  const beginFole = (item) => {
    // Capture the walking position before stopping its animation.
    const walkerRect = walker.getBoundingClientRect();
    const listRect = accordionList.getBoundingClientRect();
    const hanger = item.querySelector('.fole-hanger');
    const hangerRect = hanger?.getBoundingClientRect();
    const run = beginRun(item, 'falling');

    clearWalkerModes();
    if (!reduceMotion) {
      walker.style.left = `${walkerRect.left - listRect.left}px`;
      walker.style.top = `${walkerRect.top - listRect.top}px`;
      if (hangerRect) {
        item.style.setProperty('--fole-x', `${walkerRect.left + walkerRect.width / 2 - hangerRect.left}px`);
      }
    }
    walker.classList.add('is-falling');
    item.classList.remove('is-fole-active');
    void item.offsetWidth;
    item.classList.add('is-fole-active');
    if (reduceMotion) {
      state.walkerMode = 'fole';
    } else {
      listenForAnimation(run, 'initialFall', 'walker-fall', () => {
        state.walkerMode = 'fole';
      });
    }

    const panel = item.querySelector('.accordion-panel');
    schedule(run, 'expansion', () => finishExpansion(run), getExpansionDuration(panel) + 50);
  };

  const beginUpwardOpen = (item, source) => {
    const run = beginRun(item, source.mode === 'fole' ? 'up' : 'jumping');
    clearWalkerModes();
    walker.style.left = `${source.left}px`;
    walker.style.top = `${source.top}px`;
    item.classList.remove('is-fole-active');

    let firstMotionFinished = source.mode === 'fole';
    let expansionFinished = false;
    let upTravelStarted = false;
    let travelStart = { left: source.left, top: source.top };

    const startUpTravel = () => {
      if (!firstMotionFinished || !expansionFinished || upTravelStarted || !isCurrentRun(run)) return;
      const listRect = accordionList.getBoundingClientRect();
      const targetRect = item.querySelector('.fole-hanger img')?.getBoundingClientRect();
      if (!targetRect) return;

      upTravelStarted = true;
      const target = {
        left: targetRect.left - listRect.left + (targetRect.width - walker.offsetWidth) / 2,
        top: targetRect.top - listRect.top + (targetRect.height - walker.offsetHeight) / 2,
      };
      walker.style.left = `${travelStart.left}px`;
      walker.style.top = `${travelStart.top}px`;
      walker.style.setProperty('--up-x', `${target.left - travelStart.left}px`);
      walker.style.setProperty('--up-y', `${target.top - travelStart.top}px`);
      walker.style.setProperty('--up-duration', `${Math.min(1.5, Math.max(.7, Math.hypot(target.left - travelStart.left, target.top - travelStart.top) / 280))}s`);
      walker.classList.remove('is-jumping', 'is-jump-hold', 'is-up');
      walker.classList.add('is-up-moving');
      state.walkerMode = 'up-moving';

      listenForAnimation(run, 'up', 'walker-up-travel', () => {
        walker.style.left = `${target.left}px`;
        walker.style.top = `${target.top}px`;
        walker.classList.remove('is-up-moving');
        item.classList.add('is-fole-active');
        state.walkerMode = 'fole';
        finishExpansion(run);
      });
    };

    if (source.mode === 'work') {
      walker.classList.add('is-jumping');
      state.walkerMode = 'jumping';
      listenForAnimation(run, 'jump', 'walker-jump', () => {
        const listRect = accordionList.getBoundingClientRect();
        const rect = walker.getBoundingClientRect();
        travelStart = { left: rect.left - listRect.left, top: rect.top - listRect.top };
        walker.style.left = `${travelStart.left}px`;
        walker.style.top = `${travelStart.top}px`;
        walker.classList.remove('is-jumping');
        walker.classList.add('is-jump-hold');
        state.walkerMode = 'jump-hold';
        firstMotionFinished = true;
        startUpTravel();
      });
    } else {
      walker.classList.add('is-up');
      state.walkerMode = 'up';
    }

    const panel = item.querySelector('.accordion-panel');
    schedule(run, 'expansion', () => {
      expansionFinished = true;
      startUpTravel();
    }, getExpansionDuration(panel) + 50);
  };

  const closeOthers = (openedItem) => {
    accordionItems.forEach((item) => {
      if (item !== openedItem && item.open) item.open = false;
      if (item !== openedItem) item.classList.remove('is-fole-active');
    });
  };

  const syncTriggerWidths = () => {
    accordionList.style.removeProperty('--trigger-width');
    const referenceTrigger = document.querySelector('#qualifications .accordion-trigger');
    if (referenceTrigger) {
      accordionList.style.setProperty('--trigger-width', `${referenceTrigger.getBoundingClientRect().width}px`);
    }
  };

  accordionItems.forEach((item) => {
    const trigger = item.querySelector('.accordion-trigger');

    trigger?.addEventListener('click', () => {
      const sourceItem = state.openItem?.open ? state.openItem : accordionItems.find((candidate) => candidate.open);
      const route = sourceItem ? `${sourceItem.id}>${item.id}` : '';

      if (!item.open && sourceItem && upwardRoutes.has(route)) {
        const mode = sourceItem.id === 'works' ? 'fole' : 'work';
        pendingUpTransition = {
          sourceItem,
          targetItem: item,
          position: getCharacterPosition(sourceItem, mode),
        };
        // Stop the old fole/drop lifecycle at the handoff boundary. Its queued
        // toggle event must not reset the character before the new route starts.
        clearRun(state.run);
        state.walkerMode = 'transition-pending';
      } else {
        pendingUpTransition = null;
      }
      closeOthers(item);
    });

    item.addEventListener('toggle', () => {
      if (item.open) {
        state.openItem = item;
        closeOthers(item);
        const transition = pendingUpTransition?.targetItem === item ? pendingUpTransition : null;
        if (transition) pendingUpTransition = null;
        if (transition) beginUpwardOpen(item, transition.position);
        else beginFole(item);
        return;
      }

      item.classList.remove('is-fole-active');
      const anotherOpenItem = accordionItems.find((candidate) => candidate !== item && candidate.open);
      if (state.openItem === item) state.openItem = anotherOpenItem ?? null;

      if (state.run?.owner === item) clearRun(state.run);
      const isHandoffSource = pendingUpTransition?.sourceItem === item;
      if (!isHandoffSource && !anotherOpenItem && state.walkerItem === item) startWalking(item);
    });
  });

  syncTriggerWidths();
  startWalking(state.walkerItem);
  const syncLayout = () => {
    syncTriggerWidths();
    if (state.walkerMode === 'walking' || state.walkerMode === 'idle' || state.walkerMode === 'reduced-motion') {
      moveWalkerTo(state.walkerItem ?? accordionItems[0]);
    }
  };
  window.addEventListener('resize', syncLayout);
  document.fonts?.ready.then(syncLayout);
}
