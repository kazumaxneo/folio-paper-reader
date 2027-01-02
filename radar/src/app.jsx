import "./tokens.css"
import React from "react"
import {createRoot} from "react-dom/client"
import "./workspace.css"
import {ActivityProvider} from "./activity"
import Paper from "./paper"
import {CiteWindow} from "./word"
import {Readers} from "./readers"
import "./style.css"
import "./paper.css"
import "./research.css"
import "./liquid.css"
import "./panes.css"
import "./studio.css"
import "./material.css"
import "./meter.css"
import "./layers.css"
import "./bridge.css"

createRoot(document.getElementById("root")).render(location.hash.split("?")[0]==="#cite"?<CiteWindow/>:
 <Readers><div className="workspace"><div className="desk-windows">
  <div className="desk-window" id="view-paper" data-view="active">
   <ActivityProvider tabId="tab-paper"><Paper/></ActivityProvider>
  </div></div></div></Readers>);
import "./library.css"
import "./compact.css"
import "./genres.css"
import "./related.css"
import "./title-tools.css"
import "./paper-graph.css"
import "./graph-controls.css"
