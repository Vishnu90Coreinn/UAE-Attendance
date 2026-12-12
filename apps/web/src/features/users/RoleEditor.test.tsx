import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { PermissionInfo, RoleDetail, SaveRoleInput } from "../../api/roles";
import { phoneNavFor } from "../../components/navItems";
import { RoleEditor } from "./RoleEditor";

const permissions = ["finance.expenses.view"];
const catalogue: PermissionInfo[] = [{key: permissions[0], module: "Finance", label: "View expenses", sensitive: false, onlyReads: true, requires: []}];
function editor(hiddenOnPhone: string[] = []) {
  const start: SaveRoleInput = {name: "HR", description: "", permissions, isReadOnly: false, assignableByUserManagers: true, hiddenOnPhone};
  const role: RoleDetail = {...start, id: 4, isBuiltIn: true, isLocked: false, userCount: 1, canEdit: true};
  const save = vi.fn();
  render(<RouterProvider router={createMemoryRouter([{path: "/", element: <RoleEditor role={role} start={start} templates={[]} catalogue={catalogue}
    isAdministrator own={new Set(permissions)} pending={false} onSave={save} onCopy={()=>{}} onDelete={()=>{}} onBack={()=>{}} onDirty={()=>{}} />}])}/>);
  return save;
}

it("lets HR hide My Expenses independently of Finance Expenses and saves that choice", () => {
  const save = editor();
  const phone = screen.getByRole("group", {name: "On phones"});
  fireEvent.click(within(phone).getByRole("checkbox", {name: "My Expenses"}));
  expect(within(phone).getByRole("checkbox", {name: "Expenses"})).toBeChecked();
  fireEvent.submit(screen.getByRole("form", {name: "Role HR"}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({hiddenOnPhone: ["my-expenses"]}));
  const {tabs, more} = phoneNavFor({id:1, username:"hr",role:"HR",permissions,canSubmitExpenses:true, hiddenOnPhone: save.mock.calls[0][0].hiddenOnPhone});
  expect([...tabs,...more].map(i=>i.path)).not.toContain("/my-expenses");
  expect([...tabs,...more].map(i=>i.path)).toContain("/finance/expenses");
});

it("preserves hidden self-service pages when saving other role details", () => {
  const save = editor(["my-expenses", "my-leave"]);
  fireEvent.change(screen.getByLabelText("What is this role for?"), {target:{value:"Updated description"}});
  fireEvent.submit(screen.getByRole("form", {name:"Role HR"}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({hiddenOnPhone:["my-expenses", "my-leave"]}));
});


it("does not restore salary access when editing a legacy role's description", () => {
  const saved = vi.fn();
  const start: SaveRoleInput = {name:"Legacy",description:"",permissions:["payroll.view"],isReadOnly:false,assignableByUserManagers:true,hiddenOnPhone:[]};
  const role: RoleDetail = {...start,id:9,isBuiltIn:false,isLocked:false,userCount:1,canEdit:true};
  const catalogue: PermissionInfo[] = [
    {key:"workers.pay.view",module:"Workers",label:"See salaries",onlyReads:true,sensitive:true,requires:[]},
    {key:"payroll.view",module:"Payroll",label:"See payroll",onlyReads:true,sensitive:false,requires:["workers.pay.view"]},
  ];
  render(<RouterProvider router={createMemoryRouter([{path:"/",element:<RoleEditor role={role} start={start} templates={[]} catalogue={catalogue}
    isAdministrator own={new Set(catalogue.map(p=>p.key))} pending={false} onSave={saved} onCopy={()=>{}} onDelete={()=>{}} onBack={()=>{}} onDirty={()=>{}}/>}])}/>);
  fireEvent.change(screen.getByLabelText("What is this role for?"),{target:{value:"Description only"}});
  fireEvent.submit(screen.getByRole("form",{name:"Role Legacy"}));
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({permissions:[]}));
  // Explicitly choosing payroll is different: its salary dependency is visible and included.
  fireEvent.click(within(screen.getByRole("group",{name:"Access to Payroll Summary"})).getByRole("radio",{name:"View"}));
  fireEvent.submit(screen.getByRole("form",{name:"Role Legacy"}));
  expect(saved.mock.calls.at(-1)?.[0].permissions).toEqual(expect.arrayContaining(["workers.pay.view","payroll.view"]));
});

it("says why Full cannot be reached when the user lacks one of the page's actions", () => {
  const catalogue: PermissionInfo[] = [
    {key:"letters.view",module:"HR Letters",label:"See requests",onlyReads:true,sensitive:false,requires:[]},
    {key:"letters.approve",module:"HR Letters",label:"Approve letters",onlyReads:false,sensitive:false,requires:["letters.view"]},
    {key:"letters.prepareAll",module:"HR Letters",label:"Prepare for site workers",onlyReads:false,sensitive:false,requires:["letters.view"]},
  ];
  const start: SaveRoleInput = {name:"Clerk",description:"",permissions:["letters.view"],isReadOnly:false,assignableByUserManagers:true,hiddenOnPhone:[]};
  const role: RoleDetail = {...start,id:9,isBuiltIn:false,isLocked:false,userCount:0,canEdit:true};
  render(<RouterProvider router={createMemoryRouter([{path:"/",element:<RoleEditor role={role} start={start} templates={[]} catalogue={catalogue}
    isAdministrator={false} own={new Set(["letters.view","letters.approve"])} pending={false} onSave={()=>{}} onCopy={()=>{}} onDelete={()=>{}} onBack={()=>{}} onDirty={()=>{}}/>}])}/>);
  fireEvent.click(within(screen.getByRole("group",{name:"Access to HR Letters"})).getByRole("radio",{name:"Full"}));
  expect(screen.getByText("You cannot give Full: you do not have “Prepare for site workers” yourself.")).toBeInTheDocument();
});
