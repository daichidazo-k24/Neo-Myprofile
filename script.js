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
      'is-walking-in', 'is-facing-left', 'is-facing-right', 'is-jumping', 'is-up-moving', 'is-up'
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

    trigger?.addEventListener('click', () => closeOthers(item));

    item.addEventListener('toggle', () => {
      if (item.open) {
        state.openItem = item;
        closeOthers(item);
        beginFole(item);
        return;
      }

      item.classList.remove('is-fole-active');
      if (state.openItem === item) state.openItem = null;

      if (state.run?.owner === item) clearRun(state.run);
      if (state.walkerItem === item) startWalking(item);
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
