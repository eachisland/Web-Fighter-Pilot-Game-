/**
 * JET FURY — fsm.js
 * Reusable Finite State Machine (FSM) class.
 * Can be attached to any game entity (enemy, NPC, boss, etc.)
 */

'use strict';

class FSM {
  /**
   * @param {Object} states  - { stateName: { enter, update, exit } }
   * @param {string} initial - name of the initial state
   */
  constructor(states, initial) {
    this.states       = states;
    this.currentState = null;
    this.owner        = null; // set by the entity that owns this FSM
    this.setState(initial);
  }

  /**
   * Transition to a new state.
   * Calls exit() on the current state and enter() on the next state.
   * @param {string} name - target state name
   */
  setState(name) {
    if (!this.states[name]) {
      console.warn(`FSM: unknown state "${name}"`);
      return;
    }
    // Exit current state
    if (this.currentState && this.states[this.currentState].exit) {
      this.states[this.currentState].exit.call(this.owner);
    }
    this.currentState = name;
    // Enter new state
    if (this.states[this.currentState].enter) {
      this.states[this.currentState].enter.call(this.owner);
    }
  }

  /**
   * Tick the active state's update function.
   * @param {number} dt - delta time in seconds
   */
  update(dt) {
    if (this.currentState && this.states[this.currentState].update) {
      this.states[this.currentState].update.call(this.owner, dt);
    }
  }
}
