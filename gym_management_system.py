# gym_management_system.py

import tkinter as tk
from tkinter import ttk, font
from tkinter import messagebox
import tkinter
from member import Member
from styles import setup_styles
from constants import MEMBERSHIP_PLANS
import pandas as pd
import json
import os

class GymManagementSystem:
    def __init__(self, master=None):
        self.master = master
        self.master.title("Gym Management System")
        self.master.geometry("1200x800")  # Increased window size
        
        self.customFont = font.Font(family="Calibri", size=12)  # Calibri font

        self.style = ttk.Style()
        self.style.configure("Treeview", font=self.customFont)
        self.style.configure("TLabel", font=self.customFont)
        self.style.configure("TButton", font=self.customFont)
        self.style.configure("TEntry", font=self.customFont)
        
        self.id_var = tk.StringVar()
        self.id_var.trace_add("write", self.validate_id)
        self.membership_plan_var = tk.StringVar()
        self.note_var = tk.StringVar()
        self.phone_number_var = tk.StringVar()
        self.phone_number_var.trace_add("write", self.validate_phone_number)
        
        self.members = []
        self.member_ids = {}
        
        self.create_widgets()  # Widgets are created
        self.read_members_from_excel()  # Read from Excel instead of JSON
        self.load_members()  # Populate the tree view with the loaded members
        
        # Set up validation command for the phone number after creating the phone_number_entry
        vcmd_phone = (self.master.register(self.validate_phone_number), '%d', '%i', '%P', '%s', '%S', '%v', '%V', '%W')
        self.phone_number_entry = ttk.Entry(self.add_member_frame, textvariable=self.phone_number_var, validate='key', validatecommand=vcmd_phone)
        self.phone_number_entry.grid(column=1, row=2, padx=5, pady=5, sticky=tk.W)

    def read_members_from_excel(self):
        file_path = 'members.xlsx'
        
        # Check if the Excel file exists
        if not os.path.exists(file_path):
            # If the file does not exist, create an empty DataFrame with the specified headers
            df = pd.DataFrame(columns=['ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes'])
            # Save the empty DataFrame as an Excel file
            df.to_excel(file_path, index=False)
            print(f"Created a new 'members.xlsx' file with headers.")
            # Initialize an empty dictionary for members since the file was just created
#             self.members = {}
        else:
            # If the file exists, read the Excel file into a DataFrame
            df = pd.read_excel(file_path)
            # Check if the 'ID' column is in the DataFrame
            if 'ID' not in df.columns:
                raise ValueError("The 'ID' column is missing from the Excel file.")
            # Convert the DataFrame to a dictionary with the ID as the key
            for member_id, member_info in df.iterrows():
                self.members.append(member_info.to_dict())
        
        # Refresh the treeview to display the current state of members
        self.refresh_treeview()


    def save_members_to_excel(self):
        # Convert the members dictionary to a list of dictionaries for DataFrame
        if all(isinstance(member, dict) for member in self.members):
            members_list = [
                {
                    'ID': member_info.get('ID', None),
                    'Name': member_info.get('Name', None),
                    'Phone Number': member_info.get('Phone Number', None),
                    'Membership Plan': member_info.get('Membership Plan', None),
                    'Notes': member_info.get('Notes', None),
                }
                for member_info in self.members
            ]

            # Create a DataFrame with the desired column headers
            df = pd.DataFrame(members_list, columns=['ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes'])

            # Save the DataFrame to an Excel file
            try:
                df.to_excel('members.xlsx', index=False)
                # messagebox.showinfo("Success", "Members saved to Excel successfully.")
            except Exception as e:
                messagebox.showerror("Error", f"Failed to save members to Excel. Error: {str(e)}")
        else:
            messagebox.showerror("Error", "self.members is not a list of dictionary.")

        
    # Assuming `tree` is your TreeView widget and `self.members` is your data
    def insert_member_to_treeview(self, member):
        if all(key in member for key in ['ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes']):
            self.tree.insert('', 'end', values=(member['ID'], member['Name'], member['Phone Number'], member['Membership Plan'], member['Notes']))
        else:
            print("The member dictionary does not contain all the required keys.")

    def on_tree_select(self, event):
        # Get the selected item
        selected_item = self.tree.selection()

        if selected_item:  # If there is a selected item
            selected_item = selected_item[0]  # Get the actual item
            member_info = self.tree.item(selected_item, 'values')

            # Set the form fields with the selected member's information
            self.id_var.set(member_info[0])
            self.name_var.set(member_info[1])
            self.phone_number_var.set(member_info[2])
            self.membership_plan_var.set(member_info[3])
            self.notes_text.delete('1.0', tk.END)  # Clear the current notes
            if member_info[4] != 'nan':  # Add notes if they exist
                self.notes_text.insert('1.0', member_info[4])





    def create_widgets(self):
        # Initialize the Notebook widget
        self.tabControl = ttk.Notebook(self.master)
        self.tab1 = ttk.Frame(self.tabControl)
        self.tab2 = ttk.Frame(self.tabControl)
        self.tabControl.add(self.tab1, text='Members')
        self.tabControl.add(self.tab2, text='Attendance')
        self.tabControl.pack(expand=1, fill="both", padx=10, pady=10)

        # Members Tab
        # Initialize the Treeview widget within the first tab
        self.tree = ttk.Treeview(self.tab1)
        self.tree.column('#0', width=0, stretch=tk.NO)
        self.tree['columns'] = ('ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes')

        # Configure columns
        self.tree.column('ID', minwidth=100, width=100, stretch=tk.NO)
        self.tree.column('Name', minwidth=200, width=200, stretch=tk.NO)
        self.tree.column('Phone Number', minwidth=150, width=150, stretch=tk.NO)
        self.tree.column('Membership Plan', minwidth=200, width=200, stretch=tk.NO)
        self.tree.column('Notes', minwidth=300, width=500, stretch=tk.NO)

        # Configure headings
        self.tree.heading('ID', text='ID')
        self.tree.heading('Name', text='Name')
        self.tree.heading('Phone Number', text='Phone Number')
        self.tree.heading('Membership Plan', text='Membership Plan')
        self.tree.heading('Notes', text='Notes')

        # Disable column resizing by intercepting the event
        def _on_click(event):
            if self.tree.identify_region(event.x, event.y) == "separator":
                return "break"

        self.tree.bind('<Button-1>', _on_click)
        
        # Disable column resizing by the user
        for col in self.tree['columns']:
            self.tree.heading(col, text=col, anchor='w', command=lambda _col=col: None)
        
        # Pack the tree at the top of the members tab
        self.tree.pack(side=tk.TOP, fill=tk.BOTH, expand=True, padx=10, pady=(0, 10))
        
        self.tree.bind('<<TreeviewSelect>>', self.on_tree_select)

        # Add Member Frame
        self.add_member_frame = ttk.LabelFrame(self.tab1, text='Add / Update Member')
        self.add_member_frame.pack(fill="both", expand=True, padx=10, pady=10)
        self.add_member_frame.columnconfigure(0, weight=1)
        self.add_member_frame.columnconfigure(1, weight=2)
        self.add_member_frame.columnconfigure(2, weight=1)

        # Add Member Form Widgets
        ttk.Label(self.add_member_frame, text='ID:').grid(column=0, row=0, sticky=tk.W, padx=10, pady=10)
        ttk.Label(self.add_member_frame, text='Name:').grid(column=0, row=1, sticky=tk.W, padx=10, pady=10)
        ttk.Label(self.add_member_frame, text='Phone Number:').grid(column=0, row=2, sticky=tk.W, padx=10, pady=10)
        ttk.Label(self.add_member_frame, text='Membership Plan:').grid(column=0, row=3, sticky=tk.W, padx=10, pady=10)
        ttk.Label(self.add_member_frame, text='Notes:').grid(column=0, row=4, sticky=tk.NW, padx=5, pady=5)

        self.notes_text = tk.Text(self.add_member_frame, wrap='word', height=5, font=self.customFont)
        self.notes_text.grid(column=1, row=4, sticky=tk.EW, padx=5, pady=5)
        self.add_member_frame.columnconfigure(1, weight=1)  # Make the text field expandable

        self.id_var = tk.StringVar()
        self.name_var = tk.StringVar()
        self.phone_number_var = tk.StringVar()
        self.membership_plan_var = tk.StringVar()

        vcmd_phone = (self.master.register(self.validate_phone_number), '%d', '%i', '%P', '%s', '%S', '%v', '%V', '%W')
        self.phone_number_entry = ttk.Entry(self.add_member_frame, textvariable=self.phone_number_var, validate='key', validatecommand=vcmd_phone)
        self.phone_number_entry.grid(column=1, row=2, padx=5, pady=5, sticky=tk.W)

        vcmd = (self.master.register(self.validate_id), '%S')
        ttk.Entry(self.add_member_frame, textvariable=self.id_var, validate='key', validatecommand=vcmd).grid(column=1, row=0, padx=5, pady=5, sticky=tk.W)
        ttk.Entry(self.add_member_frame, textvariable=self.name_var).grid(column=1, row=1, padx=5, pady=5, sticky=tk.W)
        # Removed the duplicate phone_number_var entry
        ttk.Entry(self.add_member_frame, textvariable=self.membership_plan_var).grid(column=1, row=3, padx=5, pady=5, sticky=tk.W)

        ttk.Button(self.add_member_frame, text='Add Member', command=self.add_member).grid(column=0, row=5, padx=10, pady=10, sticky=tk.W)
        ttk.Button(self.add_member_frame, text='Update Member', command=self.update_member).grid(column=1, row=5, padx=10, pady=10, sticky=tk.W)
        ttk.Button(self.add_member_frame, text='Delete Member', command=self.delete_member).grid(column=2, row=5, padx=10, pady=10, sticky=tk.W)

        membership_plans = [
            "1 - Year Subscription",
            "6 - Month Subscription",
            "3 - Month Subscription",
            "2 - Month Subscription",
            "1 - Month Subscription",
            "15 days Subscription",
            "7 Days Subscription",
            "1 day Subscription"
        ]
        membership_plan_combobox = ttk.Combobox(self.add_member_frame, textvariable=self.membership_plan_var, values=membership_plans, state='readonly')
        membership_plan_combobox.grid(column=1, row=3, padx=5, pady=5, sticky=tk.W)
        # Load members into the treeview
        self.load_members()
            
    def refresh_treeview(self):
        # Clear the tree view
        for i in self.tree.get_children():
            self.tree.delete(i)

        # Add members to the tree view
        for member_info in self.members:
            self.tree.insert('', 'end', values=(member_info['ID'], member_info['Name'], member_info['Phone Number'], member_info['Membership Plan'], member_info['Notes']))

            
                                        ############# Validation ###################
    
    def validate_id(self, S):
        if S.isdigit() or S == "":
            return True
        else:
            self.master.bell()
            return False
    
    def validate_phone_number(self, action, index, value_if_allowed, prior_value, text, validation_type, trigger_type, widget_name):
        # if the action is 1, it means that user is trying to add characters.
        if action == '1':
            # First check if all characters are digits.
            if not text.isdigit():
                return False
            
            # Check the total length of the phone number after adding the new digit.
            if len(value_if_allowed) > 11:
                return False
            
            # If the first digit is being added, it must be 0.
            if index == '0' and text != '0':
                return False
            
            # If the second digit is being added, it must be 1.
            if index == '1' and text != '1':
                return False
            
        return True

                                        ############# Members Control ###################

    def add_member(self):
        # Fetch values from the Tkinter variables
        member_id = self.id_var.get()
        name = self.name_var.get()
        phone_number = self.phone_number_var.get()
        membership_plan = self.membership_plan_var.get()
        notes = self.notes_text.get("1.0", tk.END).strip()  # Get text from Text widget

        # Validate the input before adding
        if not member_id or not name or not phone_number or not membership_plan:
            messagebox.showerror("Error", "All fields are required except notes.")
            return

        # Check if a member with the same ID already exists
        if member_id in self.member_ids:
            # Member ID already exists, show an error message
            messagebox.showerror("Error", "A member with this ID already exists.")
            return

        # Member ID does not exist, proceed to add the member
        new_member = {
            'ID': member_id,
            'Name': name,
            'Phone Number': phone_number,
            'Membership Plan': membership_plan,
            'Notes': notes,
        }
        self.members.append(new_member)
        self.member_ids[member_id] = new_member
        self.insert_member_to_treeview(new_member)
        self.save_members_to_excel()


    def delete_member(self):
        selected_item = self.tree.selection()
        if not selected_item:  # No item selected
            messagebox.showerror("Error", "No member selected.")
            return

        selected_item = selected_item[0]  # Get the selected item
        selected_member_id_str = str(self.tree.item(selected_item)['values'][0])  # Get the member ID from the selected item
        
        # Ask the user for confirmation before deleting
        response = messagebox.askyesno("Confirm Delete", f"Are you sure you want to delete member with ID {selected_member_id_str}?")
        if response:
            # User confirmed the deletion
            member_index_list = [index for index, member in enumerate(self.members) if str(member['ID']) == selected_member_id_str]
            
            if member_index_list:
                member_index = member_index_list[0]  # Get the index of the member to delete
                self.members.pop(member_index)  # Delete the member from the list
                self.tree.delete(selected_item)  # Remove the member from the TreeView
                self.save_members_to_excel()  # Save the updated list to Excel
                messagebox.showinfo("Success", f"Member with ID {selected_member_id_str} deleted successfully.")
            else:
                messagebox.showerror("Error", f"Member with ID {selected_member_id_str} not found in the system.")
        else:
            # User canceled the deletion
            messagebox.showinfo("Cancelled", "Member deletion cancelled.")

            
    
    def update_member(self):
        selected_item = self.tree.selection()
        if not selected_item:  # No item selected
            messagebox.showerror("Error", "No member selected.")
            return

        selected_item = selected_item[0]  # Get the selected item
        selected_member_id_str = str(self.tree.item(selected_item)['values'][0])  # Get the member ID from the selected item

        # Fetch values from the Tkinter variables
        name = self.name_var.get()
        phone_number = self.phone_number_var.get()
        membership_plan = self.membership_plan_var.get()
        notes = self.notes_text.get("1.0", tk.END).strip()  # Get text from Text widget

        # Find the index of the member to update using a list comprehension
        member_index_list = [index for index, member in enumerate(self.members) if str(member['ID']) == selected_member_id_str]
        
        if member_index_list:
            member_index = member_index_list[0]  # Get the index of the member to update
            # Update the member's attributes
            self.members[member_index]['Name'] = name
            self.members[member_index]['Phone Number'] = phone_number
            self.members[member_index]['Membership Plan'] = membership_plan
            self.members[member_index]['Notes'] = notes
            # Refresh the TreeView
            self.refresh_treeview()
            # Save the updated members to Excel
            self.save_members_to_excel()
            messagebox.showinfo("Success", f"Member with ID {selected_member_id_str} updated successfully.")
        else:
            messagebox.showerror("Error", f"Member with ID {selected_member_id_str} not found in the system.")


            
    def load_members(self):
        for i in self.tree.get_children():
            self.tree.delete(i)
        for member in self.members:
            # Insert the member data into the treeview
            self.tree.insert('', 'end', values=(member['ID'], member['Name'], member['Phone Number'], member['Membership Plan'], member['Notes']))

                                        ############# Clearence ###################

    def clear_form(self):
        # Clear all fields
        self.id_var.set('')
        self.name_var.set('')
        self.phone_number_var.set('')
        self.membership_plan_var.set('')
        self.notes_text.delete('1.0', tk.END)
        # Optionally, refresh the treeview if needed
        self.refresh_treeview()
