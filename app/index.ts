/**
 * App entry point.
 *
 * Import order matters here and is not incidental: `./src/polyfills` replaces the global
 * fetch with Expo's streaming-capable one, and must be evaluated before anything
 * constructs a model provider. ES modules evaluate imports in order, so keeping this line
 * first is the guarantee.
 */

import "./src/polyfills";

import { registerRootComponent } from "expo";

import App from "./App";

registerRootComponent(App);
