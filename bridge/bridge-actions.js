// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site, the bridge loads it in a hidden frame on this site's origin, which has
// no page. Only the names in the manifest's "actions.agentTools" reach a partner's agents.
//
// Every action here only reads the library's public text, the same text anyone can
// read on the page, so each one is shared with every site.
import { SiteActions } from "../site-actions.js";

/**
 * Shares the library's reads with the partner sites that call its network.
 */
class BridgeActions {
  /**
   * Every site on the web. These reads return only the public text the page shows.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    for (const definition of [
      SiteActions.searchAction(),
      SiteActions.sectionAction(),
      SiteActions.scheduleAction(),
      SiteActions.changesAction(),
      SiteActions.infoAction(),
      SiteActions.searchActsAction(),
      SiteActions.actSectionAction(),
    ]) {
      actions.register({
        ...definition,
        availability: "bridge",
        callerOrigins: BridgeActions.EVERY_SITE,
      });
    }
  }
}

export const registerActions = BridgeActions.registerActions;
