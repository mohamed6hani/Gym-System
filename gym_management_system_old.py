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
            self.members = {}
        else:
            # If the file exists, read the Excel file into a DataFrame
            df = pd.read_excel(file_path)
            # Check if the 'ID' column is in the DataFrame
            if 'ID' not in df.columns:
                raise ValueError("The 'ID' column is missing from the Excel file.")
            # Convert the DataFrame to a dictionary with the ID as the key
            self.members = df.set_index('ID').to_dict('index')
        
        # Refresh the treeview to display the current state of members
        self.refresh_treeview()


    def save_members_to_excel(self):
        # Convert the members dictionary to a list of dictionaries for DataFrame
        if all(isinstance(member, dict) for member in self.members):
            members_list = [
                {
                    'ID': member_info['member_id'] if 'member_id' in member_info else None,
                    'Name': member_info['name'] if 'name' in member_info else None,
                    'Phone Number': member_info['phone_number'] if 'phone_number' in member_info else None,
                    'Membership Plan': member_info['membership_plan'] if 'membership_plan' in member_info else None,
                    'Notes': member_info['Notes'] if 'Notes' in member_info else None,
                }
                for member_info in self.members
            ]

            # Create a DataFrame with the desired column headers
            df = pd.DataFrame(members_list, columns=['ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes'])

            # Save the DataFrame to an Excel file
            df.to_excel('members.xlsx', index=False)

            # You can add a success message here if you want
            messagebox.showinfo("Success", "Members saved to Excel successfully.")
        else:
            print("self.members is not a list of dictionary.")

        
    # Assuming `tree` is your TreeView widget and `self.members` is your data
    def insert_member_to_treeview(self, member):
        if all(key in member for key in ['ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes']):
            self.treeview.insert('', 'end', values=(member['ID'], member['Name'], member['Phone Number'], member['Membership Plan'], member['Notes']))
        else:
            print("The member dictionary does not contain all the required keys.")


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

    # If you have additional code to update other widgets or statuses, add it here

            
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
            'Phone Number': phone_number,
            'Membership Plan': membership_plan,
            'ID': member_id,
            'Name': name,
            'Phone Number': phone_number,
            'Membership Plan': membership_plan,
            'Notes': notes,
        }
        self.members.append(new_member)
        self.member_ids[member_id] = len(self.members) - 1
        self.insert_member_to_treeview(new_member)
        self.save_members_to_excel()

    def delete_member(self):
        selected_item = self.tree.selection()[0]
        selected_member_id_str = self.tree.item(selected_item)['values'][0]
        if selected_member_id_str in self.member_ids:
            self.members.pop(self.member_ids[selected_member_id_str])
            del self.member_ids[selected_member_id_str]
            self.tree.delete(selected_item)
            self.save_members_to_excel()
            self.clear_form()
            messagebox.showinfo("Success", f"Member with ID {selected_member_id_str} deleted successfully.")
        else:
            messagebox.showerror("Error", f"Member with ID {selected_member_id_str} not found in the system.")
    
    def update_member(self):
        # Retrieve the member ID from the entry field
        member_id = self.id_var.get()

        # Check if the member ID exists in the members dictionary
        if member_id in self.members:
            # Update the member's information in the dictionary
            member_index = self.member_ids[member_id]
            member = self.members[member_index]
            member['name'] = self.name_var.get()
            member_index = self.member_ids[member_id]
            member = self.members[member_index]
            member['phone_number'] = self.phone_number_var.get()
            member_index = self.member_ids[member_id]
            member = self.members[member_index]
            member['membership_plan'] = self.membership_plan_var.get()
            member_index = self.member_ids[member_id]
            member = self.members[member_index]
            member['notes'] = self.notes_text.get('1.0', tk.END).strip()

            # Update the member's information in the Treeview
            # Find the Treeview item with the matching member ID
            for item in self.tree.get_children():
                if self.tree.item(item)['values'][0] == member_id:
                    # Update the Treeview item with the new values
                    self.tree.item(item, values=(
                        member_id,
                        self.members[member_id]['name'],
                        self.members[member_id]['phone_number'],
                        self.members[member_id]['membership_plan'],
                        self.members[member_id]['notes']
                    ))
                    break  # Exit the loop once the item is found and updated

            # Save the updated members list to the Excel file
            self.save_members_to_excel()

            # Show a success message
            messagebox.showinfo("Success", "Member updated successfully.")
        else:
            # If the member ID does not exist, show an error message
            messagebox.showerror("Error", "Member ID not found.")



    # def delete_member(self):
    #     selected_items = self.tree.selection()
    #     if selected_items:  # Check if there is an item selected
    #         selected_item = selected_items[0]
    #         selected_member_id = self.tree.item(selected_item)['values'][0]
            
    #         # Convert to string if the IDs are stored as strings in the dictionary
    #         selected_member_id_str = str(selected_member_id)

    #         # Ask for confirmation
    #         response = messagebox.askyesno("Confirm Delete", f"Are you sure you want to delete member with ID {selected_member_id_str}?")
    #         if response:
    #             # Proceed with deletion if the user confirmed
    #             try:
    #                 # Attempt to delete the member from the dictionary
    #                 del self.members[selected_member_id_str]
    #                 # Delete the member from the treeview
    #                 self.tree.delete(selected_item)
    #                 # Save the updated members list to the Excel file
    #                 self.save_members_to_excel()
    #                 # Clear the form if needed
    #                 self.clear_form()
    #                 # Show a success message
    #                 messagebox.showinfo("Success", f"Member with ID {selected_member_id_str} deleted successfully.")
    #             except KeyError:
    #                 messagebox.showerror("Error", f"Member with ID {selected_member_id_str} not found in the system.")
    #             except Exception as e:
    #                 messagebox.showerror("Error", f"An unexpected error occurred: {e}")
    #     else:
    #         messagebox.showerror("Selection Error", "No member selected to delete.")

            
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
