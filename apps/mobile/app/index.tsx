import { Redirect } from "expo-router";
import React from "react";

export default function AppEntry(): React.JSX.Element {
  return <Redirect href="/(buyer)" />;
}
