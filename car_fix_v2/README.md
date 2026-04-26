# Dataset Creation Script

This repository contains a script to create a dataset by extracting frame IDs, image names, and timestamps from a folder, and updating annotations based on a timeline.

## How It Works

1. **Extract Frames**:
   - The script reads all image files (e.g., `.jpg`, `.png`) from the specified folder.
   - It extracts the frame ID and timestamp from the file name (assuming the file name format includes these details).

2. **Update Annotations**:
   - The script reads a timeline file (CSV format) containing segment actions, segment IDs, and other details.
   - It merges the timeline data with the extracted frame data based on the `frame_id`.

3. **Save Updated Dataset**:
   - The updated dataset is saved as a CSV file.

## Usage

1. Place your image files in the `car_fix_frametimeline` folder (or update the folder path in the script).
2. Provide a timeline file (`timeline.csv`) with the following structure:

   ```csv
   frame_id,segment_action,segment_id
   1,action_1,segment_1
   2,action_2,segment_2
   ...
   ```

3. Run the script:

   ```bash
   python create_dataset.py
   ```

4. The updated dataset will be saved as `updated_dataset.csv` (or the specified output file).

## File Structure

- `create_dataset.py`: The main script for dataset creation.
- `car_fix_frametimeline/`: Folder containing image files.
- `timeline.csv`: Timeline file with segment actions and IDs.
- `updated_dataset.csv`: Output file with the updated dataset.

## Requirements

- Python 3.6+
- pandas

Install dependencies:

```bash
pip install pandas
```