const accordionList = document.querySelector('.accordion-list');
const walker = document.querySelector('.walker');
const accordionItems = [...document.querySelectorAll('.accordion-item')];
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (accordionList && walker && accordionItems.length) {
  let activeItem = null;
  let foleTimer = null;
  let expansionTimer = null;
  let landingTimer = null;
  let confusionTimer = null;
  let openingGeneration = 0;
  let dropEndHandler = null;
  let walkInEndHandler = null;

  const clearDropEndHandler = () => {
    if (!dropEndHandler) return;
    walker.removeEventListener('animationend', dropEndHandler);
    dropEndHandler = null;
  };

  const clearWalkInEndHandler = () => {
    if (!walkInEndHandler) return;
    walker.removeEventListener('animationend', walkInEndHandler);
    walkInEndHandler = null;
  };

  const clearLandingSequence = () => {
    window.clearTimeout(landingTimer);
    window.clearTimeout(confusionTimer);
    landingTimer = null;
    confusionTimer = null;
    clearWalkInEndHandler();
    walker.classList.remove('is-hip', 'is-confused', 'is-walking-in', 'is-facing-left', 'is-facing-right');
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

  const syncTriggerWidths = () => {
    accordionList.style.removeProperty('--trigger-width');
    const referenceTrigger = document.querySelector('#qualifications .accordion-trigger');
    if (!referenceTrigger) return;
    accordionList.style.setProperty('--trigger-width', `${referenceTrigger.getBoundingClientRect().width}px`);
  };

  const startWalking = (item) => {
    if (!item || reduceMotion) return;
    clearDropEndHandler();
    clearWalkInEndHandler();
    clearLandingSequence();
    activeItem = item;
    moveWalkerTo(item);
    walker.classList.remove('is-falling');
    walker.classList.remove('is-looping');
    walker.classList.remove('is-dropping');
    void walker.offsetWidth;
    walker.classList.add('is-looping');
  };

  const beginFole = (item) => {
    clearDropEndHandler();
    clearWalkInEndHandler();
    clearLandingSequence();
    window.clearTimeout(foleTimer);
    window.clearTimeout(expansionTimer);
    foleTimer = null;
    expansionTimer = null;
    const generation = ++openingGeneration;
    activeItem = item;
    const hanger = item.querySelector('.fole-hanger');
    if (!reduceMotion) {
      const walkerRect = walker.getBoundingClientRect();
      const listRect = accordionList.getBoundingClientRect();
      const hangerRect = hanger?.getBoundingClientRect();

      // Freeze the animated position so the fall and fole transition keep the same x coordinate.
      walker.style.left = `${walkerRect.left - listRect.left}px`;
      if (hangerRect) {
        item.style.setProperty('--fole-x', `${walkerRect.left + walkerRect.width / 2 - hangerRect.left}px`);
      }
    }
    walker.classList.remove('is-looping');
    walker.classList.remove('is-dropping');
    walker.classList.add('is-falling');
    item.classList.remove('is-fole-active');
    void item.offsetWidth;
    item.classList.add('is-fole-active');

    const panel = item.querySelector('.accordion-panel');
    expansionTimer = window.setTimeout(() => finishExpansion(item, generation), getExpansionDuration(panel) + 50);
  };

  const startLandingSequence = (expandedItem, nextItem, generation, landedLeft) => {
    const target = getWalkerPosition(nextItem);
    if (!target || openingGeneration !== generation || activeItem !== expandedItem || !expandedItem.open) return;

    walker.style.left = `${landedLeft}px`;
    walker.style.top = `${target.top}px`;
    walker.classList.remove('is-dropping', 'is-falling', 'is-looping');
    walker.classList.add('is-hip');

    landingTimer = window.setTimeout(() => {
      landingTimer = null;
      if (openingGeneration !== generation || activeItem !== expandedItem || !expandedItem.open) return;
      walker.classList.remove('is-hip');
      walker.classList.add('is-confused');

      confusionTimer = window.setTimeout(() => {
        confusionTimer = null;
        if (openingGeneration !== generation || activeItem !== expandedItem || !expandedItem.open) return;
        const walkInDistance = target.left - landedLeft;
        if (Math.abs(walkInDistance) < 1) {
          startWalking(nextItem);
          return;
        }

        walker.style.setProperty('--walk-in-x', `${walkInDistance}px`);
        walker.style.setProperty('--walk-in-duration', `${Math.min(1.1, Math.max(.25, Math.abs(walkInDistance) / 100))}s`);
        walker.classList.remove('is-confused');
        walker.classList.add('is-walking-in', walkInDistance < 0 ? 'is-facing-left' : 'is-facing-right');
        walkInEndHandler = (event) => {
          if (event.target !== walker || event.animationName !== 'walker-walk-in') return;
          clearWalkInEndHandler();
          if (openingGeneration !== generation || activeItem !== expandedItem || !expandedItem.open) return;
          walker.classList.remove('is-walking-in', 'is-facing-left', 'is-facing-right');
          startWalking(nextItem);
        };
        walker.addEventListener('animationend', walkInEndHandler);
      }, 1800);
    }, 500);
  };

  const finishExpansion = (item, generation) => {
    if (!item.open || activeItem !== item || generation !== openingGeneration) return;
    window.clearTimeout(expansionTimer);
    expansionTimer = null;
    const index = accordionItems.indexOf(item);
    const nextItem = accordionItems[index + 1];
    const isProduction = item.id === 'works';

    if (!isProduction && nextItem) {
      window.clearTimeout(foleTimer);
      foleTimer = window.setTimeout(() => {
        foleTimer = null;
        if (!item.open || activeItem !== item) return;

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
        walker.classList.remove('is-falling', 'is-looping', 'is-dropping');
        void walker.offsetWidth;
        walker.classList.add('is-dropping');

        const dropGeneration = generation;
        dropEndHandler = (event) => {
          if (event.target !== walker || event.animationName !== 'walker-drop') return;
          clearDropEndHandler();
          if (openingGeneration !== dropGeneration || activeItem !== item || !item.open) return;
          walker.classList.remove('is-dropping');
          startLandingSequence(item, nextItem, dropGeneration, startLeft);
        };
        walker.addEventListener('animationend', dropEndHandler);
      }, 2000);
    }
    // Production keeps the fole animation running after expansion.
  };

  const closeOthers = (openedItem) => {
    accordionItems.forEach((item) => {
      if (item !== openedItem && item.open) item.open = false;
      if (item !== openedItem) item.classList.remove('is-fole-active');
    });
  };

  accordionItems.forEach((item) => {
    const trigger = item.querySelector('.accordion-trigger');

    trigger?.addEventListener('click', () => {
      if (!item.open) closeOthers(item);
    });

    item.addEventListener('toggle', () => {
      if (item.open) {
        closeOthers(item);
        beginFole(item);
      } else {
        item.classList.remove('is-fole-active');
        if (activeItem === item) {
          clearDropEndHandler();
          clearWalkInEndHandler();
          clearLandingSequence();
          window.clearTimeout(foleTimer);
          window.clearTimeout(expansionTimer);
          foleTimer = null;
          expansionTimer = null;
          openingGeneration += 1;
          walker.classList.remove('is-falling');
          walker.classList.remove('is-dropping', 'is-walking-in', 'is-facing-left', 'is-facing-right');
          startWalking(item);
        }
      }
    });
  });

  syncTriggerWidths();
  startWalking(accordionItems[0]);
  window.addEventListener('resize', () => {
    syncTriggerWidths();
    moveWalkerTo(activeItem ?? accordionItems[0]);
  });
  document.fonts?.ready.then(() => {
    syncTriggerWidths();
    moveWalkerTo(activeItem ?? accordionItems[0]);
  });
}
